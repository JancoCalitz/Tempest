import type { Place } from '../types/weather'
import { routeHref, type Route } from './routes'
import { toPlace } from './savedPlacesStorage'

// Links like "#/fishing?lat=-34.4&lon=20.84&name=Witsand". The part after # is
// never sent to the server that hosts the page.

export function placeHash(route: Route, place: Place): string {
  const p = new URLSearchParams({ lat: String(+place.lat.toFixed(4)), lon: String(+place.lon.toFixed(4)) })
  // "My location" means nothing to the person who opens the link.
  if (place.origin !== 'device') {
    if (place.name) p.set('name', place.name)
    if (place.region) p.set('region', place.region)
    if (place.country) p.set('country', place.country)
    if (place.countryCode) p.set('cc', place.countryCode)
    if (place.detail) p.set('detail', place.detail)
  }
  return `${routeHref(route)}?${p}`
}

/** The place in a shared link, or null when there is none or it is malformed. */
export function placeFromHash(hash: string): Place | null {
  const at = hash.indexOf('?')
  if (at < 0) return null
  const p = new URLSearchParams(hash.slice(at + 1))
  const number = (key: string) => {
    const v = p.get(key)
    return v === null || v.trim() === '' ? undefined : Number(v)
  }
  const name = p.get('name')
  return toPlace({
    lat: number('lat'),
    lon: number('lon'),
    name,
    region: p.get('region'),
    country: p.get('country'),
    countryCode: p.get('cc'),
    origin: name ? 'search' : 'globe',
    detail: p.get('detail'),
  })
}
