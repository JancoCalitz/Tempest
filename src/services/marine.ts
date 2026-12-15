import type { MarineForecast, MarineHour, OffshoreSample, SecondOpinion, SecondOpinionHour } from '../types/marine'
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

/** Hours of sea conditions loaded, from the current hour: enough to finish the third day. */
export const MARINE_HOURS = 72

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

/** Rings sampled around the chosen spot, km, for the open sea a boat heads into. */
export const OFFSHORE_RINGS = [10, 20, 40] as const
const BEARINGS = [0, 45, 90, 135, 180, 225, 270, 315]
const OFFSHORE_VARS = ['wave_height', 'wave_period', 'wave_direction']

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

/** The point `km` away on a bearing (flat-earth step, fine at these distances). */
export function offsetPoint(at: { lat: number; lon: number }, km: number, bearing: number): { lat: number; lon: number } {
  const r = (bearing * Math.PI) / 180
  const lat = at.lat + (km / 111.2) * Math.cos(r)
  const lon = at.lon + (km / (111.2 * Math.cos((at.lat * Math.PI) / 180))) * Math.sin(r)
  return { lat: Math.max(-89.9, Math.min(89.9, lat)), lon: ((((lon + 180) % 360) + 360) % 360) - 180 }
}

export function offshoreRing(at: { lat: number; lon: number }): { ringKm: number; bearing: number; lat: number; lon: number }[] {
  return OFFSHORE_RINGS.flatMap((ringKm) => BEARINGS.map((bearing) => ({ ringKm, bearing, ...offsetPoint(at, ringKm, bearing) })))
}

/** Waves on the rings. Nearest cell, not nearest sea cell, so points on land come back empty and are dropped. */
export function offshoreUrl(at: { lat: number; lon: number }): string {
  const ring = offshoreRing(at)
  const p = new URLSearchParams({
    latitude: ring.map((r) => r.lat.toFixed(4)).join(','),
    longitude: ring.map((r) => r.lon.toFixed(4)).join(','),
    hourly: OFFSHORE_VARS.join(','),
    forecast_hours: String(MARINE_HOURS),
    cell_selection: 'nearest',
    timezone: 'GMT',
    timeformat: 'unixtime',
  })
  return `${MARINE_URL}?${p}`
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
export function parseOffshore(body: unknown, at: { lat: number; lon: number }, times: Date[]): OffshoreSample[] {
  const ring = offshoreRing(at)
  const items = Array.isArray(body) ? body : [body]
  if (items.length !== ring.length) invalid(`expected ${ring.length} offshore points, got ${items.length}`)
  return items.flatMap((raw, k): OffshoreSample[] => {
    if (!isObject(raw) || !isObject(raw.hourly) || !Array.isArray(raw.hourly.time)) return []
    const index = new Map(raw.hourly.time.map((t, i) => [unixDate(t)?.getTime(), i]))
    const col = (v: string) => column(raw.hourly as Json, v, (raw.hourly as Json & { time: unknown[] }).time.length)
    const [h, p, d] = OFFSHORE_VARS.map(col)
    const pick = (c: unknown[]) => times.map((t) => {
      const i = index.get(t.getTime())
      return i === undefined ? null : num(c[i])
    })
    const waveHeight = pick(h)
    // A land cell has no waves at any hour: not open sea.
    if (waveHeight.every((v) => v === null)) return []
    return [
      {
        ringKm: ring[k].ringKm,
        bearing: ring[k].bearing,
        point: point(raw) ?? { lat: ring[k].lat, lon: ring[k].lon },
        waveHeight,
        wavePeriod: pick(p),
        waveDirection: pick(d),
      },
    ]
  })
}

export function parseMarine(
  marineBody: unknown,
  windBody: unknown,
  at: { lat: number; lon: number },
  retrievedAt: Date,
  offshoreBody?: unknown,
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
    offshore: seaPoint && offshoreBody !== undefined ? parseOffshore(offshoreBody, at, marine.times) : [],
    source: { provider: 'Open-Meteo', url: OPEN_METEO_SITE, retrievedAt },
  }
}

/**
 * Sea conditions near a point for the next 72 hours, plus waves on rings out
 * to 40 km. About 26 Open-Meteo calls (one per sampled point); cached for 10 minutes.
 */
export async function fetchMarine(lat: number, lon: number, signal?: AbortSignal): Promise<MarineForecast> {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`
  const cached = cache.get(key)
  if (cached) return cached
  const [marineBody, windBody, offshoreBody] = await Promise.all([
    getJson(marineUrl(lat, lon), signal),
    getJson(seaWindUrl(lat, lon), signal),
    getJson(offshoreUrl({ lat, lon }), signal),
  ])
  const forecast = parseMarine(marineBody, windBody, { lat, lon }, new Date(), offshoreBody)
  cache.set(key, forecast)
  return forecast
}

// ---- Second opinion: GFS wind and GFS-Wave (WAVEWATCH III) ----

/** Open-Meteo model ids for NOAA's GFS and its 0.25° GFS-Wave. */
export const GFS_WIND_MODEL = 'gfs_seamless'
export const GFS_WAVE_MODEL = 'ncep_gfswave025'
const GFS_WIND_VARS = ['wind_speed_10m', 'wind_gusts_10m', 'wind_direction_10m']
const GFS_WAVE_VARS = ['wave_height', 'wave_period', 'wave_direction']

const opinionCache = new TtlCache<SecondOpinion>(FORECAST_TTL_MS)

export function clearSecondOpinionCache() {
  opinionCache.clear()
}

export function gfsWindUrl(lat: number, lon: number): string {
  const p = params(lat, lon, GFS_WIND_VARS)
  p.set('models', GFS_WIND_MODEL)
  return `${FORECAST_URL}?${p}`
}

export function gfsWaveUrl(lat: number, lon: number): string {
  const p = params(lat, lon, GFS_WAVE_VARS)
  p.set('models', GFS_WAVE_MODEL)
  return `${MARINE_URL}?${p}`
}

/** Joins the GFS wind and GFS-Wave responses by time; hours missing from either stay null. */
export function parseSecondOpinion(windBody: unknown, waveBody: unknown, retrievedAt: Date): SecondOpinion {
  const wind = block(windBody, 'GFS wind')
  const wave = block(waveBody, 'GFS-Wave')
  const [ws, wg, wd] = GFS_WIND_VARS.map((v) => column(wind.hourly, v, wind.times.length))
  const [h, p, d] = GFS_WAVE_VARS.map((v) => column(wave.hourly, v, wave.times.length))
  const windIndex = new Map(wind.times.map((t, i) => [t.getTime(), i]))
  const waveIndex = new Map(wave.times.map((t, i) => [t.getTime(), i]))
  const times = [...new Set([...wind.times, ...wave.times].map((t) => t.getTime()))].sort((a, b) => a - b)
  const hours = times.map((t): SecondOpinionHour => {
    const i = windIndex.get(t)
    const j = waveIndex.get(t)
    const at = (c: unknown[], k: number | undefined) => (k === undefined ? null : num(c[k]))
    return {
      time: new Date(t),
      wind: at(ws, i),
      gusts: at(wg, i),
      windDirection: at(wd, i),
      waveHeight: at(h, j),
      wavePeriod: at(p, j),
      waveDirection: at(d, j),
    }
  })
  const hasWaves = hours.some((x) => x.waveHeight !== null)
  return {
    windPoint: point(wind.item),
    wavePoint: hasWaves ? point(wave.item) : null,
    hours,
    source: { provider: 'Open-Meteo', url: OPEN_METEO_SITE, retrievedAt },
  }
}

/** GFS wind and GFS-Wave waves near a point for the next 72 hours. Two Open-Meteo calls; cached for 10 minutes. */
export async function fetchSecondOpinion(lat: number, lon: number, signal?: AbortSignal): Promise<SecondOpinion> {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`
  const cached = opinionCache.get(key)
  if (cached) return cached
  const [windBody, waveBody] = await Promise.all([getJson(gfsWindUrl(lat, lon), signal), getJson(gfsWaveUrl(lat, lon), signal)])
  const opinion = parseSecondOpinion(windBody, waveBody, new Date())
  opinionCache.set(key, opinion)
  return opinion
}
