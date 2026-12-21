import { searchPlaces } from '../../services/openMeteo'
import { searchAddresses, type AddressResults } from '../../services/photon'
import type { Place } from '../../types/weather'
import type { GeoPoint } from '../../utils/geo'

/** The selected place, when there is one: results near it and in its country come first. */
export type Near = GeoPoint & { countryCode?: string }

export interface FoundPlaces {
  places: Place[]
  /** Something the user should know about the list, such as a missing house number. */
  note: string | null
  /** True when any result comes from OpenStreetMap, which must be credited. */
  osm: boolean
  /** True while streets and suburbs are still to come. */
  pending?: boolean
}

const MAX_RESULTS = 8
/** Towns shown ahead of streets and suburbs of the same name. */
const TOWNS_FIRST = 3
/** Two results of one name this close (degrees, about 5 km) are the same place. */
const SAME_PLACE = 0.05

const fold = (s = '') => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

/** Towns whose name matches, those in the selected place's country first. */
function leadTowns(query: string, towns: Place[], country?: string): Place[] {
  const q = fold(query)
  const home = (t: Place) => (country && t.countryCode === country ? 0 : 1)
  return towns
    .filter((t) => fold(t.name).startsWith(q))
    .sort((a, b) => home(a) - home(b))
    .slice(0, TOWNS_FIRST)
}

/** Drops repeats: one name in one area, or one name at nearly one spot. */
export function mergePlaces(query: string, towns: Place[], addresses: Place[], country?: string): Place[] {
  const lead = leadTowns(query, towns, country)
  // A suburb of that name in the same country beats towns of that name abroad.
  const homely = country ? addresses.filter((a) => a.countryCode === country && fold(a.name) === fold(query)) : []
  const local = lead.filter((t) => t.countryCode === country)
  const all = [...local, ...homely, ...lead, ...addresses, ...towns.filter((t) => !lead.includes(t))]
  const kept: Place[] = []
  for (const p of all) {
    const repeat = kept.findIndex(
      (k) =>
        fold(k.name) === fold(p.name) &&
        ((k.region === p.region && k.country === p.country) ||
          (Math.abs(k.lat - p.lat) < SAME_PLACE && Math.abs(k.lon - p.lon) < SAME_PLACE)),
    )
    if (repeat < 0) kept.push(p)
    // The town list does not say which of its places are suburbs; the map does.
    else if (p.detail === 'suburb' && !kept[repeat].detail) kept[repeat] = { ...kept[repeat], detail: 'suburb' }
  }
  return kept.slice(0, MAX_RESULTS)
}

/**
 * Towns from Open-Meteo plus suburbs, streets and addresses from OpenStreetMap.
 * Either source can fail without losing the other; the note then says what is missing.
 * `onTowns` gets the leading towns as soon as they are known: only those that keep their place in the
 * full list, so nothing moves under the pointer when the rest arrives.
 */
export async function findPlaces(query: string, near: Near | null, signal?: AbortSignal, onTowns?: (found: FoundPlaces) => void): Promise<FoundPlaces> {
  const country = near?.countryCode
  let complete = false
  const early = searchPlaces(query, signal).then((all) => {
    const lead = mergePlaces(query, leadTowns(query, all, country), [], country).filter((t) => !country || t.countryCode === country)
    if (lead.length && !complete) onTowns?.({ places: lead, note: null, osm: false, pending: true })
    return all
  })
  const [towns, addresses] = await Promise.allSettled([early, searchAddresses(query, near, signal)])
  complete = true
  if (towns.status === 'rejected' && (addresses.status === 'rejected' || addresses.value.places.length === 0)) throw towns.reason
  const found: AddressResults = addresses.status === 'fulfilled' ? addresses.value : { places: [], missingNumber: null }
  const places = mergePlaces(query, towns.status === 'fulfilled' ? towns.value : [], found.places, country)
  return {
    places,
    note:
      addresses.status === 'rejected'
        ? 'Only towns were searched: street and suburb search is not answering.'
        : found.missingNumber
          ? `Number ${found.missingNumber} is not on the map, so this is the street.`
          : null,
    osm: places.some((p) => found.places.includes(p)),
  }
}
