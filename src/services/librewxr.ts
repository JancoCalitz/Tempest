import { WeatherServiceError } from './openMeteo'
import { abortError, withTimeout } from './http'

/**
 * LibreWXR public API (https://librewxr.net/): free, no key, CORS-enabled.
 * Data CC BY 4.0, credit "LibreWXR". It composites ground radar where a
 * national composite is open (US, Canada, Europe, Japan, …) and fills the rest
 * of 60° S – 70° N with NOAA's satellite rain estimate (RRQPE). Nowcast frames
 * are an extrapolation blended with a model: a forecast, not an observation.
 * Best-effort service with no uptime promise.
 */

export const LIBREWXR_HOST = 'https://api.librewxr.net'
const INDEX_URL = `${LIBREWXR_HOST}/public/weather-maps.json`
const AUTHORITY = 'LibreWXR'
const TIMEOUT_MS = 15_000

/** "Universal Blue": light rain in blues, heavy cells in yellow to red. */
export const RAIN_COLOR_SCHEME = 2

export type FrameKind = 'observed' | 'nowcast'

export interface ImageFrame {
  time: Date
  /** Tile path prefix, e.g. /v2/radar/1797262800. */
  path: string
  kind: FrameKind
}

export interface ImageFrames {
  /** Rain frames: past (observed) then nowcast, oldest first. */
  rain: ImageFrame[]
  /** Satellite cloud frames, hourly, oldest first. */
  satellite: ImageFrame[]
  retrievedAt: Date
}

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)

async function getJson(url: string, signal?: AbortSignal): Promise<Json> {
  const limit = withTimeout(signal, TIMEOUT_MS)
  try {
    let response: Response
    try {
      response = await fetch(url, { signal: limit.signal })
    } catch {
      if (signal?.aborted) throw abortError()
      if (limit.timedOut()) throw new WeatherServiceError('network', `${AUTHORITY} did not answer in time.`)
      throw new WeatherServiceError('network', `Could not reach ${AUTHORITY}.`)
    }
    if (response.status === 429) {
      throw new WeatherServiceError('rate-limit', `${AUTHORITY} is limiting requests right now. Try again shortly.`)
    }
    if (!response.ok) throw new WeatherServiceError('provider', `${AUTHORITY} returned HTTP ${response.status}.`)
    let body: unknown
    try {
      body = await response.json()
    } catch {
      if (signal?.aborted) throw abortError()
      throw new WeatherServiceError('invalid-response', `${AUTHORITY} returned an unreadable response.`)
    }
    if (!isObject(body)) throw new WeatherServiceError('invalid-response', `${AUTHORITY} sent a response Tempest could not read.`)
    return body
  } finally {
    limit.done()
  }
}

/** Frames from one list; entries that aren't a time plus an expected path are dropped. */
function frames(list: unknown, product: 'radar' | 'satellite', kind: FrameKind): ImageFrame[] {
  if (!Array.isArray(list)) return []
  const pattern = new RegExp(`^/v2/${product}/\\d+$`)
  return list.flatMap((f) => {
    if (!isObject(f) || typeof f.time !== 'number' || !Number.isFinite(f.time)) return []
    if (typeof f.path !== 'string' || !pattern.test(f.path)) return []
    return [{ time: new Date(f.time * 1000), path: f.path, kind }]
  })
}

const byTime = (a: ImageFrame, b: ImageFrame) => a.time.getTime() - b.time.getTime()

/** The list of available rain and satellite frames. */
export async function fetchImageFrames(signal?: AbortSignal): Promise<ImageFrames> {
  const body = await getJson(INDEX_URL, signal)
  const radar = isObject(body.radar) ? body.radar : null
  const satellite = isObject(body.satellite) ? body.satellite : null
  if (!radar || !Array.isArray(radar.past)) {
    throw new WeatherServiceError('invalid-response', `${AUTHORITY} sent a frame list Tempest could not read.`)
  }
  return {
    rain: [...frames(radar.past, 'radar', 'observed'), ...frames(radar.nowcast, 'radar', 'nowcast')].sort(byTime),
    satellite: frames(satellite?.infrared, 'satellite', 'observed').sort(byTime),
    retrievedAt: new Date(),
  }
}

/**
 * Tile URL template for a frame. Always on LIBREWXR_HOST: the index's own
 * "host" field is not trusted to choose where the browser fetches from.
 */
export function tileTemplate(frame: ImageFrame, options: { lightning?: boolean } = {}): string {
  const base = `${LIBREWXR_HOST}${frame.path}/256/{z}/{x}/{y}`
  if (frame.path.startsWith('/v2/satellite/')) return `${base}/0/0_0.png`
  // Smoothed, no snow colouring (one legend), optional lightning dots drawn on the frame they happened in.
  return `${base}/${RAIN_COLOR_SCHEME}/1_0.png${options.lightning ? '?lightning=dots' : ''}`
}

/** Index of the newest observed frame, or the last frame; -1 for none. */
export function latestObserved(list: ImageFrame[]): number {
  for (let i = list.length - 1; i >= 0; i--) if (list[i].kind === 'observed') return i
  return list.length - 1
}
