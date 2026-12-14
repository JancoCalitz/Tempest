import type { DailyHistory, GridPoint, VerificationData } from '../types/history'
import {
  FORECAST_TTL_MS,
  OPEN_METEO_SITE,
  TtlCache,
  column,
  getJson,
  invalid,
  isObject,
  num,
  str,
  unixDate,
  type Json,
} from './openMeteo'

// Open-Meteo history adapters.
// - Historical Weather API, ERA5 reanalysis (0.25°, 1940 onwards, about 5 days behind):
//   https://open-meteo.com/en/docs/historical-weather-api
// - Previous Runs API, forecasts as issued N × 24 h before the valid time (archived from 2024):
//   https://open-meteo.com/en/docs/previous-runs-api
// ERA5 is a reanalysis: observations blended with a model, not station readings.

const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive'
const PREVIOUS_RUNS_URL = 'https://previous-runs-api.open-meteo.com/v1/forecast'

/** Lead days checked in verification. */
export const LEAD_DAYS = 7
/** Days of hourly data requested for verification, ending yesterday. */
export const VERIFICATION_DAYS = 40

const historyCache = new TtlCache<DailyHistory>(60 * 60_000)
const verificationCache = new TtlCache<VerificationData>(FORECAST_TTL_MS)

export function clearHistoryCache() {
  historyCache.clear()
  verificationCache.clear()
}

/** ERA5 cells are 0.25° apart; asking for the nearest cell makes requests for one cell repeatable. */
export function era5Cell(lat: number, lon: number): { lat: number; lon: number } {
  const snap = (v: number) => Math.round(v * 4) / 4
  return { lat: snap(lat), lon: snap(lon) }
}

function grid(body: Json): GridPoint {
  const elevation = num(body.elevation)
  return {
    lat: num(body.latitude) ?? invalid('missing latitude'),
    lon: num(body.longitude) ?? invalid('missing longitude'),
    elevation: elevation === null || elevation <= -9999 ? null : elevation,
  }
}

// ------------------------------------------------------------- daily ERA5

export function era5DailyUrl(lat: number, lon: number, start: string, end: string): string {
  const cell = era5Cell(lat, lon)
  const params = new URLSearchParams({
    latitude: cell.lat.toFixed(2),
    longitude: cell.lon.toFixed(2),
    start_date: start,
    end_date: end,
    daily: 'temperature_2m_mean,precipitation_sum',
    models: 'era5',
    cell_selection: 'nearest',
    timezone: 'auto',
  })
  return `${ARCHIVE_URL}?${params}`
}

export function parseDailyHistory(body: unknown, url: string, retrievedAt: Date): DailyHistory {
  if (!isObject(body)) invalid('history body is not an object')
  const d = isObject(body.daily) ? body.daily : invalid('missing daily block')
  const rawDates = Array.isArray(d.time) ? d.time : invalid('missing daily dates')
  const dates = rawDates.map((t) => (typeof t === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : invalid('bad date')))
  return {
    grid: grid(body),
    timezone: str(body.timezone) ?? invalid('missing timezone'),
    dates,
    temperatureMean: column(d, 'temperature_2m_mean', dates.length).map(num),
    precipitation: column(d, 'precipitation_sum', dates.length).map(num),
    source: { provider: 'Open-Meteo', url: OPEN_METEO_SITE, retrievedAt },
    url,
  }
}

/** Daily ERA5 mean temperature and precipitation for a date range (inclusive). */
export async function fetchDailyHistory(
  lat: number,
  lon: number,
  start: string,
  end: string,
  signal?: AbortSignal,
): Promise<DailyHistory> {
  const url = era5DailyUrl(lat, lon, start, end)
  const cached = historyCache.get(url)
  if (cached) return cached
  const history = parseDailyHistory(await getJson(url, signal), url, new Date())
  historyCache.set(url, history)
  return history
}

// ------------------------------------------------------------ verification

const isoDay = (d: Date) => d.toISOString().slice(0, 10)

/** The window: VERIFICATION_DAYS ending yesterday (UTC). Pairs exist only where ERA5 has caught up. */
export function verificationWindow(now: Date): { start: string; end: string } {
  const day = 86_400_000
  return { start: isoDay(new Date(now.getTime() - VERIFICATION_DAYS * day)), end: isoDay(new Date(now.getTime() - day)) }
}

const leadVars = Array.from({ length: LEAD_DAYS }, (_, i) => `temperature_2m_previous_day${i + 1}`)

export function previousRunsUrl(lat: number, lon: number, start: string, end: string): string {
  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    hourly: leadVars.join(','),
    start_date: start,
    end_date: end,
    timezone: 'auto',
    timeformat: 'unixtime',
  })
  return `${PREVIOUS_RUNS_URL}?${params}`
}

export function era5HourlyUrl(lat: number, lon: number, start: string, end: string): string {
  const cell = era5Cell(lat, lon)
  const params = new URLSearchParams({
    latitude: cell.lat.toFixed(2),
    longitude: cell.lon.toFixed(2),
    hourly: 'temperature_2m',
    start_date: start,
    end_date: end,
    models: 'era5',
    cell_selection: 'nearest',
    timezone: 'auto',
    timeformat: 'unixtime',
  })
  return `${ARCHIVE_URL}?${params}`
}

function hourly(body: Json): { times: number[]; block: Json } {
  const block = isObject(body.hourly) ? body.hourly : invalid('missing hourly block')
  const raw = Array.isArray(block.time) ? block.time : invalid('missing hourly times')
  return { times: raw.map((t) => num(t) ?? invalid('bad hourly time')), block }
}

/** Joins forecasts and reanalysis on valid time; hours present in only one stay null in the other. */
export function parseVerification(
  forecastBody: unknown,
  referenceBody: unknown,
  urls: VerificationData['urls'],
  retrievedAt: Date,
): VerificationData {
  if (!isObject(forecastBody) || !isObject(referenceBody)) invalid('verification body is not an object')
  const f = hourly(forecastBody)
  const r = hourly(referenceBody)
  const refValues = column(r.block, 'temperature_2m', r.times.length).map(num)
  const refByTime = new Map(r.times.map((t, i) => [t, refValues[i]]))
  return {
    forecastGrid: grid(forecastBody),
    referenceGrid: grid(referenceBody),
    timezone: str(forecastBody.timezone) ?? invalid('missing timezone'),
    times: f.times.map((t) => unixDate(t) as Date),
    forecasts: leadVars.map((v) => column(f.block, v, f.times.length).map(num)),
    reference: f.times.map((t) => refByTime.get(t) ?? null),
    urls,
    source: { provider: 'Open-Meteo', url: OPEN_METEO_SITE, retrievedAt },
  }
}

/** Archived temperature forecasts at lead days 1–7, with ERA5 for the same hours. */
export async function fetchVerification(lat: number, lon: number, now: Date, signal?: AbortSignal): Promise<VerificationData> {
  const { start, end } = verificationWindow(now)
  const urls = { forecasts: previousRunsUrl(lat, lon, start, end), reference: era5HourlyUrl(lat, lon, start, end) }
  const key = urls.forecasts
  const cached = verificationCache.get(key)
  if (cached) return cached
  const [forecastBody, referenceBody] = await Promise.all([getJson(urls.forecasts, signal), getJson(urls.reference, signal)])
  const data = parseVerification(forecastBody, referenceBody, urls, new Date())
  verificationCache.set(key, data)
  return data
}
