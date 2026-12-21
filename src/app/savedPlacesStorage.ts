import type { Place } from '../types/weather'
import { browserStorage } from '../utils/storage'

// Stored in this browser only (localStorage). Not synced across devices.
export const PLACES_STORAGE_KEY = 'tempest.places.v1'
/** Enough for comparisons and quick switching without turning into a list to manage. */
export const MAX_SAVED_PLACES = 12

/** Two places are the same if they round to the same ~1 km point. */
export function placeKey(p: { lat: number; lon: number }): string {
  return `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`
}

/** Name for a stored device position. */
const LAST_KNOWN = 'Last known location'

function text(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 && v.length <= 200 ? v : undefined
}

/** Validates one stored or linked place; anything malformed is dropped rather than trusted. */
export function toPlace(raw: unknown): Place | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  const { lat, lon } = r
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return null
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  return {
    lat,
    lon,
    // The device may have moved since: only a fresh reading is "My location".
    name: r.origin === 'device' ? LAST_KNOWN : text(r.name),
    region: text(r.region),
    country: text(r.country),
    countryCode: text(r.countryCode),
    timezone: text(r.timezone),
    origin: r.origin === 'globe' || r.origin === 'device' ? r.origin : 'search',
    ...((r.detail === 'suburb' || r.detail === 'address') && { detail: r.detail }),
  }
}

export function loadPlaces(storage: Pick<Storage, 'getItem'> | undefined = browserStorage()): Place[] {
  try {
    const raw: unknown = JSON.parse(storage?.getItem(PLACES_STORAGE_KEY) ?? '[]')
    if (!Array.isArray(raw)) return []
    const seen = new Set<string>()
    return raw.flatMap((r): Place[] => {
      const p = toPlace(r)
      if (!p || seen.has(placeKey(p))) return []
      seen.add(placeKey(p))
      return [p]
    }).slice(0, MAX_SAVED_PLACES)
  } catch {
    return []
  }
}

export function savePlaces(places: Place[], storage: Pick<Storage, 'setItem'> | undefined = browserStorage()) {
  try {
    storage?.setItem(PLACES_STORAGE_KEY, JSON.stringify(places))
  } catch {
    // Storage full or blocked (private mode): the list lasts for this visit only.
  }
}
