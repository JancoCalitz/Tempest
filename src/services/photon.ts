import type { Place } from '../types/weather'
import type { GeoPoint } from '../utils/geo'
import { abortError, withTimeout } from './http'
import { TtlCache } from './openMeteo'

/**
 * Photon (https://photon.komoot.io/): free search over OpenStreetMap, no key.
 * It knows suburbs, streets, addresses and landmarks, which Open-Meteo's town
 * list does not. Fair use, with no promise that it is up, so callers must cope
 * without it. Data ODbL, credit "© OpenStreetMap contributors".
 */
const PHOTON_URL = 'https://photon.komoot.io/api/'
const TIMEOUT_MS = 5_000
/** Shorter queries match too much to be useful, and cost the free service. */
export const MIN_ADDRESS_LENGTH = 3
const LAYERS = ['house', 'street', 'locality', 'district', 'city']
/** Things on the map nobody means when they search for a place. */
const SKIPPED = new Set(['farmyard', 'bus_stop', 'halt', 'platform', 'stop'])
const TOWNS = new Set(['city', 'town', 'village', 'hamlet'])
const LIMIT = 6
/** The free service refuses bursts: space requests out, and try a refused one once more (ms). */
export const PACE = { spacing: 1_000, retry: 1_500 }

export interface AddressResults {
  places: Place[]
  /** The house number asked for, when the map has the street but not the number. */
  missingNumber: string | null
}

interface Hit {
  place: Place
  number?: string
  street?: string
}

const cache = new TtlCache<AddressResults>(60 * 60_000)

/** Lower case, without accents or punctuation, as separate words. */
function words(s: string): string[] {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

/** "12 Main Rd, Sea Point" → "12 Main Road, Sea Point": OpenStreetMap spells street types out. */
export function expandStreet(q: string): string {
  return q
    .replace(/\brd\b\.?/gi, 'Road')
    .replace(/\bave?\b\.?/gi, 'Avenue')
    .replace(/\bcres\b\.?/gi, 'Crescent')
    .replace(/\bblvd\b\.?/gi, 'Boulevard')
    // "St" and "Dr" can also be Saint and Doctor, so only where a street name ends.
    .replace(/(?<=\S\s)st\b\.?(?=\s*(,|$))/gi, 'Street')
    .replace(/(?<=\S\s)dr\b\.?(?=\s*(,|$))/gi, 'Drive')
}

const HOUSE_NUMBER = /\b\d{1,5}[a-z]?\b/i

function text(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined
}

function toHit(f: unknown): Hit | null {
  const { properties: p, geometry } = (f ?? {}) as { properties?: Record<string, unknown>; geometry?: { coordinates?: unknown } }
  const at = geometry?.coordinates
  if (!p || !Array.isArray(at)) return null
  const [lon, lat] = at as unknown[]
  if (typeof lat !== 'number' || typeof lon !== 'number' || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return null
  const value = text(p.osm_value) ?? ''
  if (SKIPPED.has(value)) return null
  const number = text(p.housenumber)
  const street = p.type === 'street' ? text(p.name) : text(p.street)
  const name = text(p.name) ?? (number && street ? `${number} ${street}` : undefined)
  if (!name) return null
  // Ward numbers and municipalities are how the map is administered, not how people say where they live.
  const area = [text(p.district), text(p.city), text(p.state)].filter(
    (a, i, all): a is string => !!a && a !== name && all.indexOf(a) === i && !/\bward \d+$|municipality$/i.test(a),
  )
  const detail = p.type === 'house' || p.type === 'street' ? 'address' : p.type === 'city' || TOWNS.has(value) ? undefined : 'suburb'
  return {
    place: {
      lat,
      lon,
      name,
      region: area.join(', ') || undefined,
      country: text(p.country),
      countryCode: text(p.countrycode),
      ...(detail && { detail }),
      origin: 'search',
    },
    number,
    street,
  }
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError())
    const stop = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal?.addEventListener('abort', stop, { once: true })
  })
}

let lastSent = -Infinity

/** Sends a query in its turn. One typed past while it waits is cancelled and never sent. */
async function request(q: string, near: GeoPoint | null, signal?: AbortSignal): Promise<Hit[]> {
  const send = async () => {
    const wait = lastSent + PACE.spacing - Date.now()
    if (wait > 0) await pause(wait, signal)
    lastSent = Date.now()
    return ask(q, near, signal)
  }
  try {
    return await send()
  } catch (err) {
    if (signal?.aborted) throw err
    await pause(PACE.retry, signal)
    return send()
  }
}

async function ask(q: string, near: GeoPoint | null, signal?: AbortSignal): Promise<Hit[]> {
  const params = new URLSearchParams({ q, limit: String(LIMIT), lang: 'en' })
  for (const l of LAYERS) params.append('layer', l)
  if (near) {
    // Only roughly where: enough to prefer nearby streets.
    params.set('lat', near.lat.toFixed(1))
    params.set('lon', near.lon.toFixed(1))
  }
  const limit = withTimeout(signal, TIMEOUT_MS)
  try {
    const res = await fetch(`${PHOTON_URL}?${params}`, { signal: limit.signal })
    if (!res.ok) throw new Error(`Photon answered ${res.status}`)
    const body = (await res.json()) as { features?: unknown } | null
    if (!Array.isArray(body?.features)) throw new Error('Photon sent no feature list')
    return body.features.flatMap((f) => toHit(f) ?? [])
  } finally {
    limit.done()
  }
}

/** Suburbs, streets, addresses and landmarks matching the query, nearer ones preferred. */
export async function searchAddresses(query: string, near: GeoPoint | null, signal?: AbortSignal): Promise<AddressResults> {
  const q = expandStreet(query.trim())
  if (q.length < MIN_ADDRESS_LENGTH) return { places: [], missingNumber: null }
  const key = `${q.toLowerCase()}|${near ? `${near.lat.toFixed(1)},${near.lon.toFixed(1)}` : ''}`
  const cached = cache.get(key)
  if (cached) return cached

  const hits = await request(q, near, signal)
  let results = await matchNumber(q, hits, near, signal)
  if (!results) {
    const places = hits.map((h) => h.place)
    const street = streetsIn(q, hits)[0]
    // Shops named after an area can crowd out the street asked for: put it back on top.
    results = { places: street && !places.includes(street) ? [street, ...places] : places, missingNumber: null }
  }
  cache.set(key, results)
  return results
}

/**
 * The streets a query names, when its other words fit where they are. A street that is
 * not in the hits itself is placed at something that stands on it.
 */
function streetsIn(q: string, hits: Hit[]): Place[] {
  const asked = words(q)
  const on = hits.filter((h) => {
    const street = words(h.street ?? '')
    const area = words([h.place.region, h.place.country].join(' '))
    return street.length > 1 && street.every((w) => asked.includes(w)) && asked.every((w) => street.includes(w) || area.includes(w))
  })
  const streets = on.filter((h) => h.number === undefined && h.place.name === h.street)
  if (streets.length) return streets.map((h) => h.place)
  return on.slice(0, 1).map((h) => ({ ...h.place, name: h.street }))
}

/**
 * With a house number the map does not have, Photon offers that number on other
 * streets, even on other continents. Those are dropped: the answer is the exact
 * address, or else the street with a note that the number is missing.
 * Null when there is no house number to match.
 */
async function matchNumber(q: string, hits: Hit[], near: GeoPoint | null, signal?: AbortSignal): Promise<AddressResults | null> {
  const number = HOUSE_NUMBER.exec(q)?.[0].toLowerCase()
  const rest = q.replace(HOUSE_NUMBER, ' ').replace(/^[\s,]+|[\s,]+$/g, '').replace(/\s+/g, ' ')
  if (!number || rest.length < MIN_ADDRESS_LENGTH) return null

  const asked = words(rest)
  const exact = hits.filter((h) => h.number?.toLowerCase() === number && !!h.street && words(h.street).every((w) => asked.includes(w)))
  if (exact.length) {
    return { places: exact.map((h) => ({ ...h.place, name: `${h.number} ${h.street}` })), missingNumber: null }
  }
  // "Route 62" or "Pier 39": the number belongs to the name.
  const named = hits.filter((h) => h.number === undefined && words(h.place.name ?? '').includes(number))
  if (named.length) return { places: named.map((h) => h.place), missingNumber: null }

  const known = streetsIn(rest, hits)
  if (known.length) return { places: known, missingNumber: number }
  const wider = await request(rest, near, signal)
  const streets = streetsIn(rest, wider)
  // Without the street either (a typo, say), offer what the rest of the words found.
  return streets.length ? { places: streets, missingNumber: number } : { places: wider.map((h) => h.place), missingNumber: null }
}

export function clearPhotonCache() {
  cache.clear()
}
