import type {
  CurrentConditions,
  DailyPoint,
  Forecast,
  HourlyPoint,
  Place,
} from '../types/weather'

// Adapter for the Open-Meteo forecast and geocoding APIs (no key required).
// Docs: https://open-meteo.com/en/docs · Data licence: CC BY 4.0, attribution required.
// Everything provider-specific stays in this file: responses are validated
// and converted to application types before anything else sees them.

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'
const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search'
export const OPEN_METEO_SITE = 'https://open-meteo.com/'

const FORECAST_TTL_MS = 10 * 60_000
const SEARCH_TTL_MS = 60 * 60_000
const CACHE_LIMIT = 50

const CURRENT_VARS = [
  'temperature_2m',
  'apparent_temperature',
  'relative_humidity_2m',
  'precipitation',
  'weather_code',
  'cloud_cover',
  'pressure_msl',
  'wind_speed_10m',
  'wind_direction_10m',
  'wind_gusts_10m',
  'is_day',
] as const

const HOURLY_VARS = [
  'temperature_2m',
  'precipitation_probability',
  'precipitation',
  'weather_code',
  'wind_speed_10m',
  'wind_direction_10m',
] as const

const DAILY_VARS = [
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'precipitation_sum',
  'precipitation_probability_max',
  'wind_speed_10m_max',
  'wind_gusts_10m_max',
  'sunrise',
  'sunset',
  'uv_index_max',
] as const

/** Days of forecast requested — the provider's maximum for this endpoint. */
export const FORECAST_DAYS = 16

export type WeatherErrorKind = 'network' | 'rate-limit' | 'provider' | 'invalid-response'

export class WeatherServiceError extends Error {
  readonly kind: WeatherErrorKind
  /** Seconds to wait before retrying, when the provider says so. */
  readonly retryAfter?: number

  constructor(kind: WeatherErrorKind, message: string, retryAfter?: number) {
    super(message)
    this.name = 'WeatherServiceError'
    this.kind = kind
    this.retryAfter = retryAfter
  }
}

// ---------------------------------------------------------------- caching

interface Entry<T> {
  value: T
  expires: number
}

class TtlCache<T> {
  private map = new Map<string, Entry<T>>()
  private ttl: number

  constructor(ttl: number) {
    this.ttl = ttl
  }

  get(key: string): T | undefined {
    const hit = this.map.get(key)
    if (!hit) return undefined
    if (hit.expires < Date.now()) {
      this.map.delete(key)
      return undefined
    }
    return hit.value
  }

  set(key: string, value: T) {
    if (this.map.size >= CACHE_LIMIT) {
      // Drop the oldest insertion.
      const first = this.map.keys().next().value
      if (first !== undefined) this.map.delete(first)
    }
    this.map.set(key, { value, expires: Date.now() + this.ttl })
  }

  clear() {
    this.map.clear()
  }
}

const forecastCache = new TtlCache<Forecast>(FORECAST_TTL_MS)
const searchCache = new TtlCache<Place[]>(SEARCH_TTL_MS)

/** Test helper: forget cached responses. */
export function clearOpenMeteoCache() {
  forecastCache.clear()
  searchCache.clear()
}

// ------------------------------------------------------------- validation

type Json = Record<string, unknown>

function isObject(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** A finite number, or null for anything else (null, NaN, strings, missing). */
function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined
}

function unixDate(v: unknown): Date | null {
  const n = num(v)
  return n === null ? null : new Date(n * 1000)
}

function invalid(what: string): never {
  throw new WeatherServiceError('invalid-response', `Unexpected Open-Meteo response: ${what}`)
}

/** Reads a parallel array from a block, padding with nulls when absent or short. */
function column(block: Json, key: string, length: number): unknown[] {
  const v = block[key]
  if (!Array.isArray(v)) return Array.from({ length }, () => null)
  return Array.from({ length }, (_, i) => v[i] ?? null)
}

// ---------------------------------------------------------------- fetching

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(url, { signal })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new WeatherServiceError('network', 'Could not reach Open-Meteo. Check your connection.')
  }

  if (response.status === 429) {
    const retry = Number(response.headers.get('retry-after'))
    throw new WeatherServiceError(
      'rate-limit',
      'Open-Meteo is limiting requests right now. Try again shortly.',
      Number.isFinite(retry) && retry > 0 ? retry : undefined,
    )
  }

  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new WeatherServiceError('invalid-response', `Open-Meteo returned an unreadable response (HTTP ${response.status}).`)
  }

  if (isObject(body) && body.error === true) {
    throw new WeatherServiceError('provider', str(body.reason) ?? 'Open-Meteo rejected the request.')
  }
  if (!response.ok) {
    throw new WeatherServiceError('provider', `Open-Meteo returned HTTP ${response.status}.`)
  }
  return body
}

// --------------------------------------------------------------- geocoding

/** Minimum query length the geocoder answers meaningfully. */
export const MIN_QUERY_LENGTH = 2

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const q = query.trim()
  if (q.length < MIN_QUERY_LENGTH) return []

  const key = q.toLowerCase()
  const cached = searchCache.get(key)
  if (cached) return cached

  const url = `${GEOCODING_URL}?${new URLSearchParams({ name: q, count: '8', language: 'en', format: 'json' })}`
  const body = await getJson(url, signal)
  if (!isObject(body)) invalid('geocoding body is not an object')

  // No matches: the provider omits `results` entirely.
  const raw = Array.isArray(body.results) ? body.results : []
  const places = raw.flatMap((r): Place[] => {
    if (!isObject(r)) return []
    const lat = num(r.latitude)
    const lon = num(r.longitude)
    const name = str(r.name)
    if (lat === null || lon === null || !name || Math.abs(lat) > 90 || Math.abs(lon) > 180) return []
    return [
      {
        lat,
        lon,
        name,
        region: str(r.admin1),
        country: str(r.country),
        countryCode: str(r.country_code),
        timezone: str(r.timezone),
        origin: 'search',
      },
    ]
  })

  searchCache.set(key, places)
  return places
}

// ---------------------------------------------------------------- forecast

/** Cache key: ~1 km grid, finer than any forecast model this endpoint serves. */
function forecastKey(lat: number, lon: number): string {
  return `${lat.toFixed(2)},${lon.toFixed(2)}`
}

export function forecastUrl(lat: number, lon: number): string {
  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    current: CURRENT_VARS.join(','),
    hourly: HOURLY_VARS.join(','),
    daily: DAILY_VARS.join(','),
    timezone: 'auto',
    forecast_days: String(FORECAST_DAYS),
    timeformat: 'unixtime',
  })
  return `${FORECAST_URL}?${params}`
}

export function parseForecast(body: unknown, retrievedAt: Date): Forecast {
  if (!isObject(body)) invalid('forecast body is not an object')
  const timezone = str(body.timezone) ?? invalid('missing timezone')
  const gridLat = num(body.latitude) ?? invalid('missing latitude')
  const gridLon = num(body.longitude) ?? invalid('missing longitude')

  const c = isObject(body.current) ? body.current : invalid('missing current block')
  const currentTime = unixDate(c.time) ?? invalid('missing current time')
  const isDay = num(c.is_day)
  const current: CurrentConditions = {
    time: currentTime,
    temperature: num(c.temperature_2m),
    apparentTemperature: num(c.apparent_temperature),
    humidity: num(c.relative_humidity_2m),
    precipitation: num(c.precipitation),
    weatherCode: num(c.weather_code),
    cloudCover: num(c.cloud_cover),
    pressure: num(c.pressure_msl),
    windSpeed: num(c.wind_speed_10m),
    windDirection: num(c.wind_direction_10m),
    windGusts: num(c.wind_gusts_10m),
    isDay: isDay === null ? null : isDay === 1,
  }

  const h = isObject(body.hourly) ? body.hourly : invalid('missing hourly block')
  const hTimes = Array.isArray(h.time) ? h.time : invalid('missing hourly times')
  const hn = hTimes.length
  const hCols = Object.fromEntries(HOURLY_VARS.map((k) => [k, column(h, k, hn)]))
  const hourly: HourlyPoint[] = hTimes.flatMap((t, i): HourlyPoint[] => {
    const time = unixDate(t)
    if (!time) return []
    return [
      {
        time,
        temperature: num(hCols.temperature_2m[i]),
        precipitationProbability: num(hCols.precipitation_probability[i]),
        precipitation: num(hCols.precipitation[i]),
        weatherCode: num(hCols.weather_code[i]),
        windSpeed: num(hCols.wind_speed_10m[i]),
        windDirection: num(hCols.wind_direction_10m[i]),
      },
    ]
  })

  const d = isObject(body.daily) ? body.daily : invalid('missing daily block')
  const dTimes = Array.isArray(d.time) ? d.time : invalid('missing daily times')
  const dn = dTimes.length
  const dCols = Object.fromEntries(DAILY_VARS.map((k) => [k, column(d, k, dn)]))
  const daily: DailyPoint[] = dTimes.flatMap((t, i): DailyPoint[] => {
    const date = unixDate(t)
    if (!date) return []
    return [
      {
        date,
        weatherCode: num(dCols.weather_code[i]),
        temperatureMax: num(dCols.temperature_2m_max[i]),
        temperatureMin: num(dCols.temperature_2m_min[i]),
        precipitationSum: num(dCols.precipitation_sum[i]),
        precipitationProbabilityMax: num(dCols.precipitation_probability_max[i]),
        windSpeedMax: num(dCols.wind_speed_10m_max[i]),
        windGustsMax: num(dCols.wind_gusts_10m_max[i]),
        sunrise: unixDate(dCols.sunrise[i]),
        sunset: unixDate(dCols.sunset[i]),
        uvIndexMax: num(dCols.uv_index_max[i]),
      },
    ]
  })

  // The provider uses -9999 for "unknown elevation".
  const elevation = num(body.elevation)

  return {
    gridLat,
    gridLon,
    elevation: elevation === null || elevation <= -9999 ? null : elevation,
    timezone,
    timezoneAbbreviation: str(body.timezone_abbreviation) ?? timezone,
    current,
    hourly,
    daily,
    source: { provider: 'Open-Meteo', url: OPEN_METEO_SITE, retrievedAt },
  }
}

export async function fetchForecast(lat: number, lon: number, signal?: AbortSignal): Promise<Forecast> {
  const key = forecastKey(lat, lon)
  const cached = forecastCache.get(key)
  if (cached) return cached

  const body = await getJson(forecastUrl(lat, lon), signal)
  const forecast = parseForecast(body, new Date())
  forecastCache.set(key, forecast)
  return forecast
}
