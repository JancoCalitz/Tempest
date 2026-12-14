import type { MarineForecast, MarineHour } from '../types/marine'
import {
  FORECAST_TTL_MS,
  OPEN_METEO_SITE,
  TtlCache,
  column,
  getJson,
  invalid,
  isObject,
  num,
  unixDate,
  type Json,
} from './openMeteo'

// Adapter for Open-Meteo's Marine API (no key, CC BY 4.0) plus the wind over
// the nearest sea cell from its forecast API.
// Docs: https://open-meteo.com/en/docs/marine-weather-api

const MARINE_URL = 'https://marine-api.open-meteo.com/v1/marine'
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'

/** Hours of sea conditions shown, from the current hour. */
export const MARINE_HOURS = 48

const MARINE_VARS = {
  waveHeight: 'wave_height',
  waveDirection: 'wave_direction',
  wavePeriod: 'wave_period',
  swellHeight: 'swell_wave_height',
  swellDirection: 'swell_wave_direction',
  swellPeriod: 'swell_wave_period',
  windWaveHeight: 'wind_wave_height',
  seaTemperature: 'sea_surface_temperature',
  seaLevel: 'sea_level_height_msl',
  currentSpeed: 'ocean_current_velocity',
  currentDirection: 'ocean_current_direction',
} as const satisfies Partial<Record<keyof MarineHour, string>>

const WIND_VARS = {
  wind: 'wind_speed_10m',
  gusts: 'wind_gusts_10m',
  windDirection: 'wind_direction_10m',
  visibility: 'visibility',
  weatherCode: 'weather_code',
} as const satisfies Partial<Record<keyof MarineHour, string>>

const cache = new TtlCache<MarineForecast>(FORECAST_TTL_MS)

export function clearMarineCache() {
  cache.clear()
}

function params(lat: number, lon: number, hourly: string[]): URLSearchParams {
  return new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    hourly: hourly.join(','),
    forecast_hours: String(MARINE_HOURS),
    // The nearest sea cell, so a harbour town still gets sea values.
    cell_selection: 'sea',
    timezone: 'GMT',
    timeformat: 'unixtime',
  })
}

export function marineUrl(lat: number, lon: number): string {
  return `${MARINE_URL}?${params(lat, lon, Object.values(MARINE_VARS))}`
}

export function seaWindUrl(lat: number, lon: number): string {
  return `${FORECAST_URL}?${params(lat, lon, Object.values(WIND_VARS))}`
}

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180
  const dLat = (b.lat - a.lat) * r
  const dLon = (b.lon - a.lon) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

function block(body: unknown, what: string): { item: Json; hourly: Json; times: Date[] } {
  if (!isObject(body)) invalid(`${what} body is not an object`)
  const hourly = isObject(body.hourly) ? body.hourly : invalid(`${what}: missing hourly block`)
  const raw = Array.isArray(hourly.time) ? hourly.time : invalid(`${what}: missing hourly time`)
  return { item: body, hourly, times: raw.map((t) => unixDate(t) ?? invalid(`${what}: bad hourly time`)) }
}

function point(item: Json): { lat: number; lon: number } | null {
  const lat = num(item.latitude)
  const lon = num(item.longitude)
  return lat === null || lon === null ? null : { lat, lon }
}

/** Joins the marine and wind responses by time. Hours missing from either stay null. */
export function parseMarine(
  marineBody: unknown,
  windBody: unknown,
  at: { lat: number; lon: number },
  retrievedAt: Date,
): MarineForecast {
  const marine = block(marineBody, 'marine')
  const wind = block(windBody, 'sea wind')
  const windIndex = new Map(wind.times.map((t, i) => [t.getTime(), i]))
  const marineCols = Object.fromEntries(
    Object.entries(MARINE_VARS).map(([k, v]) => [k, column(marine.hourly, v, marine.times.length)]),
  )
  const windCols = Object.fromEntries(
    Object.entries(WIND_VARS).map(([k, v]) => [k, column(wind.hourly, v, wind.times.length)]),
  )
  const hours = marine.times.map((time, i): MarineHour => {
    const j = windIndex.get(time.getTime())
    const m = (k: keyof typeof MARINE_VARS) => num(marineCols[k][i])
    const w = (k: keyof typeof WIND_VARS) => (j === undefined ? null : num(windCols[k][j]))
    return {
      time,
      waveHeight: m('waveHeight'),
      waveDirection: m('waveDirection'),
      wavePeriod: m('wavePeriod'),
      swellHeight: m('swellHeight'),
      swellDirection: m('swellDirection'),
      swellPeriod: m('swellPeriod'),
      windWaveHeight: m('windWaveHeight'),
      seaTemperature: m('seaTemperature'),
      seaLevel: m('seaLevel'),
      currentSpeed: m('currentSpeed'),
      currentDirection: m('currentDirection'),
      wind: w('wind'),
      gusts: w('gusts'),
      windDirection: w('windDirection'),
      visibility: w('visibility'),
      weatherCode: w('weatherCode'),
    }
  })
  // Inland, the marine model returns its land cell with every wave value empty.
  const hasSea = hours.some((h) => h.waveHeight !== null)
  const seaPoint = hasSea ? point(marine.item) : null
  return {
    seaPoint,
    windPoint: point(wind.item) ?? at,
    distanceKm: seaPoint ? distanceKm(at, seaPoint) : null,
    hours,
    source: { provider: 'Open-Meteo', url: OPEN_METEO_SITE, retrievedAt },
  }
}

/** Sea conditions near a point for the next 48 hours. About 3 Open-Meteo calls; cached for 10 minutes. */
export async function fetchMarine(lat: number, lon: number, signal?: AbortSignal): Promise<MarineForecast> {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`
  const cached = cache.get(key)
  if (cached) return cached
  const [marineBody, windBody] = await Promise.all([getJson(marineUrl(lat, lon), signal), getJson(seaWindUrl(lat, lon), signal)])
  const forecast = parseMarine(marineBody, windBody, { lat, lon }, new Date())
  cache.set(key, forecast)
  return forecast
}
