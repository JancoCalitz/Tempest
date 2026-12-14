import type { Place } from '../../types/weather'
import { formatLatLon } from '../../utils/geo'

/** "Western Cape, South Africa" — empty when geocoding gave neither. */
export function placeSubtitle(place: Place): string {
  return [place.region, place.country].filter(Boolean).join(', ')
}

/** Best short label: the place name, or its coordinates for a globe pick. */
export function placeLabel(place: Place, digits = 2): string {
  return place.name ?? formatLatLon(place, digits)
}
