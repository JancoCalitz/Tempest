import type { ModelForecast, ModelId, ModelInfo, ModelRun, ModelSeries } from '../types/models'
import type {
  CurrentConditions,
  DailyPoint,
  Forecast,
  GridCell,
  GridField,
  GridVariable,
  HailForecast,
  HourlyPoint,
  Place,
} from '../types/weather'
import { clampLat, normalizeLon } from '../utils/geo'
import { HAIL_HOURLY_VARIABLES, HAIL_LEVELS, hailEstimate, type HailEstimate, type HailInputs } from '../utils/hail'
import { abortError, withTimeout } from './http'

// Adapter for the Open-Meteo forecast and geocoding APIs (no key required).
// Docs: https://open-meteo.com/en/docs · Data licence: CC BY 4.0, attribution required.
// Everything provider-specific stays in this file: responses are validated
// and converted to application types before anything else sees them.

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'
const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search'
export const OPEN_METEO_SITE = 'https://open-meteo.com/'

export const FORECAST_TTL_MS = 10 * 60_000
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
  'wind_gusts_10m',
  'apparent_temperature',
  'relative_humidity_2m',
  'dew_point_2m',
  'cloud_cover',
  'uv_index',
  'visibility',
  'cape',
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
  'wind_direction_10m_dominant',
  'precipitation_hours',
  'daylight_duration',
] as const

/** Days of forecast requested — the provider's maximum for this endpoint. */
export const FORECAST_DAYS = 16

export type WeatherErrorKind = 'network' | 'rate-limit' | 'provider' | 'invalid-response'

export class WeatherServiceError extends Error {
  readonly kind: WeatherErrorKind
  /** Seconds to wait before retrying, when the provider says so. */
  readonly retryAfter?: number
  /** A server-side failure that may clear by itself (HTTP 5xx). */
  readonly transient: boolean

  constructor(kind: WeatherErrorKind, message: string, retryAfter?: number, transient = false) {
    super(message)
    this.name = 'WeatherServiceError'
    this.kind = kind
    this.retryAfter = retryAfter
    this.transient = transient
  }
}

// ---------------------------------------------------------------- caching
// Helpers below are exported for the other Open-Meteo adapters (history.ts).

interface Entry<T> {
  value: T
  expires: number
}

export class TtlCache<T> {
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
const gridCache = new TtlCache<GridField>(FORECAST_TTL_MS)
const hailCache = new TtlCache<HailForecast>(FORECAST_TTL_MS)

/** Test helper: forget cached responses. */
export function clearOpenMeteoCache() {
  forecastCache.clear()
  searchCache.clear()
  gridCache.clear()
  hailCache.clear()
  modelCache.clear()
  runCache.clear()
}

// ------------------------------------------------------------- validation

export type Json = Record<string, unknown>

export function isObject(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** A finite number, or null for anything else (null, NaN, strings, missing). */
export function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

export function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined
}

export function unixDate(v: unknown): Date | null {
  const n = num(v)
  return n === null ? null : new Date(n * 1000)
}

export function invalid(what: string): never {
  throw new WeatherServiceError('invalid-response', `Open-Meteo sent a response Tempest could not read (${what}).`)
}

/** Reads a parallel array from a block, padding with nulls when absent or short. */
export function column(block: Json, key: string, length: number): unknown[] {
  const v = block[key]
  if (!Array.isArray(v)) return Array.from({ length }, () => null)
  return Array.from({ length }, (_, i) => v[i] ?? null)
}

// ---------------------------------------------------------------- fetching

/**
 * Retry policy for transient failures: dropped connections, timeouts, rate
 * limits and overloaded servers. Exported so tests can shorten the waits.
 */
export const RETRY = {
  /** Wait before each retry, in ms. Two retries, then the error is shown. */
  delays: [1_000, 3_000] as number[],
  /** Longest Retry-After Tempest will wait for silently, in seconds. */
  maxRetryAfter: 10,
  /** Per-attempt time limit, in ms. */
  timeoutMs: 20_000,
}

function sentence(text: string): string {
  const t = text.trim()
  return /[.!?]$/.test(t) ? t : `${t}.`
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError())
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/** Errors worth another attempt: the same request may well succeed shortly. */
function isTransient(err: unknown): err is WeatherServiceError {
  return err instanceof WeatherServiceError && (err.kind === 'network' || err.kind === 'rate-limit' || err.transient)
}

async function attempt(url: string, signal?: AbortSignal): Promise<unknown> {
  // A hung connection ends after the time limit, while a caller's cancel stays a cancel.
  const limit = withTimeout(signal, RETRY.timeoutMs)
  try {
    let response: Response
    try {
      response = await fetch(url, { signal: limit.signal })
    } catch {
      if (signal?.aborted) throw abortError()
      throw new WeatherServiceError(
        'network',
        limit.timedOut()
          ? `Open-Meteo did not answer within ${RETRY.timeoutMs / 1000} seconds.`
          : 'Could not reach Open-Meteo. Check your connection.',
      )
    }

    if (response.status === 429) {
      const retry = Number(response.headers.get('retry-after'))
      throw new WeatherServiceError(
        'rate-limit',
        'Open-Meteo is limiting requests right now. Try again shortly.',
        Number.isFinite(retry) && retry > 0 ? retry : undefined,
      )
    }

    // 5xx: the server failed, not the request; worth retrying.
    const serverError = response.status >= 500
    let body: unknown
    try {
      body = await response.json()
    } catch {
      if (signal?.aborted) throw abortError()
      throw new WeatherServiceError(
        'invalid-response',
        `Open-Meteo returned an unreadable response (HTTP ${response.status}).`,
        undefined,
        serverError,
      )
    }

    if (isObject(body) && body.error === true) {
      const reason = str(body.reason)
      throw new WeatherServiceError(
        'provider',
        reason ? `Open-Meteo reported: ${sentence(reason)}` : 'Open-Meteo rejected the request.',
        undefined,
        serverError,
      )
    }
    if (!response.ok) {
      throw new WeatherServiceError('provider', `Open-Meteo returned HTTP ${response.status}.`, undefined, serverError)
    }
    return body
  } finally {
    limit.done()
  }
}

export async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  for (let i = 0; ; i++) {
    try {
      return await attempt(url, signal)
    } catch (err) {
      if (!isTransient(err) || i >= RETRY.delays.length) throw err
      // Honour a short Retry-After; a long one is the user's call, via "Try again".
      if (err.retryAfter !== undefined && err.retryAfter > RETRY.maxRetryAfter) throw err
      const wait = Math.max(RETRY.delays[i], (err.retryAfter ?? 0) * 1000)
      await sleep(wait, signal)
    }
  }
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
        windGusts: num(hCols.wind_gusts_10m[i]),
        apparentTemperature: num(hCols.apparent_temperature[i]),
        humidity: num(hCols.relative_humidity_2m[i]),
        dewPoint: num(hCols.dew_point_2m[i]),
        cloudCover: num(hCols.cloud_cover[i]),
        uvIndex: num(hCols.uv_index[i]),
        visibility: num(hCols.visibility[i]),
        cape: num(hCols.cape[i]),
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
        windDirectionDominant: num(dCols.wind_direction_10m_dominant[i]),
        precipitationHours: num(dCols.precipitation_hours[i]),
        daylightDuration: num(dCols.daylight_duration[i]),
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

// -------------------------------------------------------------------- grid

/** Samples per side of the regional grid (GRID_SIZE² locations per request). */
export const GRID_SIZE = 11
/** Degrees between samples. Coarser than the models, so detail is not invented. */
export const GRID_SPACING = 1
/**
 * Grid centres snap to this lattice (degrees), so selecting nearby points
 * reuses one request instead of spending ~120 calls on each click.
 */
export const GRID_SNAP = 3
/** Hourly valid times requested, from the current hour. */
export const GRID_HOURS = 48

type BasicGridVariable = Exclude<GridVariable, 'hail'>
const GRID_VARS: Record<BasicGridVariable, string> = {
  temperature: 'temperature_2m',
  precipitation: 'precipitation',
  cloudCover: 'cloud_cover',
}
const GRID_VARIABLES = Object.keys(GRID_VARS) as BasicGridVariable[]

/** Grid centre for a point: snapped, and kept far enough from the poles for a full grid. */
export function gridCentre(lat: number, lon: number): { lat: number; lon: number } {
  const half = ((GRID_SIZE - 1) / 2) * GRID_SPACING
  const limit = 90 - half - GRID_SPACING
  const snappedLat = Math.round(lat / GRID_SNAP) * GRID_SNAP
  return {
    lat: Math.max(-limit, Math.min(limit, snappedLat)),
    lon: normalizeLon(Math.round(lon / GRID_SNAP) * GRID_SNAP),
  }
}

/** Cells row by row, north to south, west to east. Longitudes wrap across the antimeridian. */
export function gridCells(centre: { lat: number; lon: number }): GridCell[] {
  const half = (GRID_SIZE - 1) / 2
  const r = GRID_SPACING / 2
  const cells: GridCell[] = []
  for (let row = 0; row < GRID_SIZE; row++) {
    const lat = clampLat(centre.lat + (half - row) * GRID_SPACING)
    for (let col = 0; col < GRID_SIZE; col++) {
      const lon = normalizeLon(centre.lon + (col - half) * GRID_SPACING)
      cells.push({
        lat,
        lon,
        west: normalizeLon(lon - r),
        east: normalizeLon(lon + r),
        south: lat - r,
        north: lat + r,
      })
    }
  }
  return cells
}

function gridParams(cells: GridCell[], hourly: readonly string[]): URLSearchParams {
  return new URLSearchParams({
    latitude: cells.map((c) => c.lat.toFixed(2)).join(','),
    longitude: cells.map((c) => c.lon.toFixed(2)).join(','),
    hourly: hourly.join(','),
    forecast_hours: String(GRID_HOURS),
    // Nearest model cell, not the default land preference: an even field near coasts.
    cell_selection: 'nearest',
    timezone: 'GMT',
    timeformat: 'unixtime',
  })
}

export function gridUrl(cells: GridCell[]): string {
  return `${FORECAST_URL}?${gridParams(cells, GRID_VARIABLES.map((v) => GRID_VARS[v]))}`
}

/** The hail-index grid: the same cells, with the variables SHIP needs. */
export function hailGridUrl(cells: GridCell[]): string {
  const params = gridParams(cells, HAIL_HOURLY_VARIABLES)
  params.set('wind_speed_unit', 'ms')
  return `${FORECAST_URL}?${params}`
}

/** Validated grid response: one item per cell (null when unusable) and the shared times. */
function gridItems(body: unknown, cells: GridCell[]): { items: (Json | null)[]; times: Date[] } {
  // One location comes back as an object, several as an array.
  const raw = Array.isArray(body) ? body : [body]
  if (raw.length !== cells.length) invalid(`expected ${cells.length} grid points, got ${raw.length}`)
  const first = raw[0]
  const hourly0 = isObject(first) && isObject(first.hourly) ? first.hourly : invalid('missing hourly block')
  const rawTimes = Array.isArray(hourly0.time) ? hourly0.time : invalid('missing hourly time')
  const times = rawTimes.map((t) => unixDate(t) ?? invalid('bad hourly time'))
  // A point without an hourly block stays null (missing), never zero.
  const items = raw.map((item) => (isObject(item) && isObject(item.hourly) ? item : null))
  return { items, times }
}

function gridField(
  centre: { lat: number; lon: number },
  cells: GridCell[],
  times: Date[],
  values: GridField['values'],
  retrievedAt: Date,
): GridField {
  const r = GRID_SPACING / 2
  const half = ((GRID_SIZE - 1) / 2) * GRID_SPACING + r
  return {
    centre,
    spacing: GRID_SPACING,
    bounds: {
      west: normalizeLon(centre.lon - half),
      east: normalizeLon(centre.lon + half),
      south: Math.max(-90, centre.lat - half),
      north: Math.min(90, centre.lat + half),
    },
    cells,
    times,
    values,
    source: { provider: 'Open-Meteo', url: OPEN_METEO_SITE, retrievedAt },
  }
}

const emptyGrid = (times: Date[], cells: GridCell[]) =>
  times.map(() => new Array<number | null>(cells.length).fill(null))

export function parseGrid(
  body: unknown,
  centre: { lat: number; lon: number },
  cells: GridCell[],
  retrievedAt: Date,
): GridField {
  const { items, times } = gridItems(body, cells)
  const values: GridField['values'] = {}
  for (const v of GRID_VARIABLES) {
    const grid = emptyGrid(times, cells)
    items.forEach((item, cell) => {
      if (!item) return
      const col = column(item.hourly as Json, GRID_VARS[v], times.length)
      for (let t = 0; t < times.length; t++) grid[t][cell] = num(col[t])
    })
    values[v] = grid
  }
  return gridField(centre, cells, times, values, retrievedAt)
}

/** SHIP per hour and cell; null where any ingredient was missing. */
export function parseHailGrid(
  body: unknown,
  centre: { lat: number; lon: number },
  cells: GridCell[],
  retrievedAt: Date,
): GridField {
  const { items, times } = gridItems(body, cells)
  const grid = emptyGrid(times, cells)
  items.forEach((item, cell) => {
    if (!item) return
    hailSeries(item, times.length).forEach((e, t) => {
      grid[t][cell] = e ? e.ship : null
    })
  })
  return gridField(centre, cells, times, { hail: grid }, retrievedAt)
}

/** Regional forecast grid around a point (snapped; see GRID_SNAP). Cached for 10 minutes. */
export async function fetchGrid(lat: number, lon: number, signal?: AbortSignal): Promise<GridField> {
  const centre = gridCentre(lat, lon)
  const key = `${centre.lat},${centre.lon}`
  const cached = gridCache.get(key)
  if (cached) return cached

  const cells = gridCells(centre)
  const body = await getJson(gridUrl(cells), signal)
  const field = parseGrid(body, centre, cells, new Date())
  gridCache.set(key, field)
  return field
}

/**
 * Hail-index grid around a point, on the same cells as fetchGrid. Costs about
 * 2.2 Open-Meteo calls per cell (22 variables), so it is loaded only while the
 * hail layer is on. Cached for 10 minutes.
 */
export async function fetchHailGrid(lat: number, lon: number, signal?: AbortSignal): Promise<GridField> {
  const centre = gridCentre(lat, lon)
  const key = `hail:${centre.lat},${centre.lon}`
  const cached = gridCache.get(key)
  if (cached) return cached

  const cells = gridCells(centre)
  const body = await getJson(hailGridUrl(cells), signal)
  const field = parseHailGrid(body, centre, cells, new Date())
  gridCache.set(key, field)
  return field
}

// -------------------------------------------------------------------- hail

/** Hours of hail index shown for a place. */
export const HAIL_HOURS = 72

/** Builds each hour's SHIP inputs from one location's response and computes the estimate. */
export function hailSeries(item: Json, length: number): (HailEstimate | null)[] {
  const hourly = isObject(item.hourly) ? item.hourly : {}
  const col = (name: string) => column(hourly, name, length)
  const cols = Object.fromEntries(HAIL_HOURLY_VARIABLES.map((v) => [v, col(v)]))
  const at = (name: string, i: number) => num(cols[name]?.[i] ?? null)
  const elevation = num(item.elevation)
  return Array.from({ length }, (_, i) => {
    const levels = Object.fromEntries(
      HAIL_LEVELS.map((p) => [
        p,
        {
          temperature: at(`temperature_${p}hPa`, i),
          dewPoint: at(`dew_point_${p}hPa`, i),
          height: at(`geopotential_height_${p}hPa`, i),
          speed: at(`wind_speed_${p}hPa`, i),
          direction: at(`wind_direction_${p}hPa`, i),
        },
      ]),
    ) as HailInputs['levels']
    return hailEstimate({
      elevation,
      cape: at('cape', i),
      freezingLevel: at('freezing_level_height', i),
      surfacePressure: at('surface_pressure', i),
      dewPoint2m: at('dew_point_2m', i),
      wind10m: { speed: at('wind_speed_10m', i), direction: at('wind_direction_10m', i) },
      levels,
    })
  })
}

export function hailUrl(lat: number, lon: number): string {
  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    hourly: HAIL_HOURLY_VARIABLES.join(','),
    forecast_hours: String(HAIL_HOURS),
    wind_speed_unit: 'ms',
    timezone: 'GMT',
    timeformat: 'unixtime',
  })
  return `${FORECAST_URL}?${params}`
}

export function parseHail(body: unknown, retrievedAt: Date): HailForecast {
  if (!isObject(body)) invalid('hail body is not an object')
  const hourly = isObject(body.hourly) ? body.hourly : invalid('missing hourly block')
  const rawTimes = Array.isArray(hourly.time) ? hourly.time : invalid('missing hourly time')
  const times = rawTimes.map((t) => unixDate(t) ?? invalid('bad hourly time'))
  return {
    times,
    estimates: hailSeries(body, times.length),
    source: { provider: 'Open-Meteo', url: OPEN_METEO_SITE, retrievedAt },
  }
}

/** Hourly hail index for a place, the next 72 hours. Cached for 10 minutes. */
export async function fetchHail(lat: number, lon: number, signal?: AbortSignal): Promise<HailForecast> {
  const key = forecastKey(lat, lon)
  const cached = hailCache.get(key)
  if (cached) return cached
  const forecast = parseHail(await getJson(hailUrl(lat, lon), signal), new Date())
  hailCache.set(key, forecast)
  return forecast
}

// ------------------------------------------------------------------ models

interface ModelSpec extends ModelInfo {
  /** `models=` value for the forecast API. */
  api: string
  /** Domain name for the metadata API (run times). */
  meta: string
}

/**
 * Global deterministic models whose latest run time the provider reports.
 * Regional "seamless" blends are left out on purpose: they switch source by
 * location, so no single run time would describe them. GEM is left out
 * because its metadata currently reports a run months old.
 * Run times: https://open-meteo.com/en/docs/model-updates
 */
const MODEL_SPECS: ModelSpec[] = [
  { id: 'ecmwf', name: 'ECMWF IFS', centre: 'ECMWF, Europe', grid: 'about 25 km', api: 'ecmwf_ifs025', meta: 'ecmwf_ifs025' },
  { id: 'gfs', name: 'NOAA GFS', centre: 'NOAA, United States', grid: '13–25 km', api: 'gfs_global', meta: 'ncep_gfs025' },
  { id: 'icon', name: 'DWD ICON', centre: 'DWD, Germany', grid: 'about 13 km', api: 'icon_global', meta: 'dwd_icon_global_native' },
  { id: 'ukmo', name: 'Met Office', centre: 'Met Office, United Kingdom', grid: 'about 10 km', api: 'ukmo_global_deterministic_10km', meta: 'ukmo_global_deterministic_10km' },
  { id: 'arpege', name: 'ARPEGE', centre: 'Météo-France', grid: 'about 25 km', api: 'meteofrance_arpege_world', meta: 'meteofrance_arpege_world025' },
  { id: 'jma', name: 'JMA GSM', centre: 'JMA, Japan', grid: 'about 55 km', api: 'jma_gsm', meta: 'jma_gsm' },
]

export const MODELS: ModelInfo[] = MODEL_SPECS.map(({ id, name, centre, grid }) => ({ id, name, centre, grid }))

const MODEL_VARS = { temperature: 'temperature_2m', precipitation: 'precipitation', windSpeed: 'wind_speed_10m' } as const
/** Local calendar days requested for the lab. */
export const MODEL_DAYS = 7

const META_URL = 'https://api.open-meteo.com/data'
const modelCache = new TtlCache<ModelForecast>(FORECAST_TTL_MS)
const runCache = new TtlCache<ModelRun>(FORECAST_TTL_MS)

export function modelForecastUrl(lat: number, lon: number): string {
  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    hourly: Object.values(MODEL_VARS).join(','),
    models: MODEL_SPECS.map((m) => m.api).join(','),
    timezone: 'auto',
    forecast_days: String(MODEL_DAYS),
    timeformat: 'unixtime',
  })
  return `${FORECAST_URL}?${params}`
}

export function parseModelForecast(body: unknown, retrievedAt: Date): ModelForecast {
  if (!isObject(body)) invalid('model body is not an object')
  const timezone = str(body.timezone) ?? invalid('missing timezone')
  const h = isObject(body.hourly) ? body.hourly : invalid('missing hourly block')
  const rawTimes = Array.isArray(h.time) ? h.time : invalid('missing hourly times')
  const times = rawTimes.map((t) => unixDate(t) ?? invalid('bad hourly time'))
  const n = times.length

  // Columns come back suffixed with the model: temperature_2m_ecmwf_ifs025.
  // A model the provider omits, or hours past its range, stay null.
  const series = Object.fromEntries(
    MODEL_SPECS.map((m) => [
      m.id,
      {
        temperature: column(h, `${MODEL_VARS.temperature}_${m.api}`, n).map(num),
        precipitation: column(h, `${MODEL_VARS.precipitation}_${m.api}`, n).map(num),
        windSpeed: column(h, `${MODEL_VARS.windSpeed}_${m.api}`, n).map(num),
      },
    ]),
  ) as Record<ModelId, ModelSeries>

  return {
    gridLat: num(body.latitude) ?? invalid('missing latitude'),
    gridLon: num(body.longitude) ?? invalid('missing longitude'),
    timezone,
    timezoneAbbreviation: str(body.timezone_abbreviation) ?? timezone,
    times,
    series,
    source: { provider: 'Open-Meteo', url: OPEN_METEO_SITE, retrievedAt },
  }
}

/** Hourly temperature, precipitation and wind from every model in MODELS. Cached for 10 minutes. */
export async function fetchModelForecast(lat: number, lon: number, signal?: AbortSignal): Promise<ModelForecast> {
  const key = forecastKey(lat, lon)
  const cached = modelCache.get(key)
  if (cached) return cached
  const forecast = parseModelForecast(await getJson(modelForecastUrl(lat, lon), signal), new Date())
  modelCache.set(key, forecast)
  return forecast
}

export function modelRunUrl(model: ModelId): string {
  const spec = MODEL_SPECS.find((m) => m.id === model) ?? invalid(`unknown model ${model}`)
  return `${META_URL}/${spec.meta}/static/meta.json`
}

export function parseModelRun(model: ModelId, body: unknown): ModelRun {
  if (!isObject(body)) invalid('model metadata is not an object')
  const hours = (v: unknown) => {
    const s = num(v)
    return s === null || s <= 0 ? null : s / 3600
  }
  // The provider reports 0 for an unknown time.
  const time = (v: unknown) => {
    const d = unixDate(v)
    return d && d.getTime() > 0 ? d : null
  }
  return {
    model,
    initialised: time(body.last_run_initialisation_time),
    available: time(body.last_run_availability_time),
    updateHours: hours(body.update_interval_seconds),
    stepHours: hours(body.temporal_resolution_seconds),
    dataEnd: time(body.data_end_time),
  }
}

/** Latest run of one model (documented metadata API; not counted against limits). */
export async function fetchModelRun(model: ModelId, signal?: AbortSignal): Promise<ModelRun> {
  const cached = runCache.get(model)
  if (cached) return cached
  const run = parseModelRun(model, await getJson(modelRunUrl(model), signal))
  runCache.set(model, run)
  return run
}

/**
 * A run is stale when it is older than two update cycles plus a day: the
 * provider has stopped receiving that model, so its numbers are not current.
 */
export function isRunStale(run: ModelRun, now: Date): boolean {
  if (!run.initialised) return false
  const limit = ((run.updateHours ?? 6) * 2 + 24) * 3_600_000
  return now.getTime() - run.initialised.getTime() > limit
}
