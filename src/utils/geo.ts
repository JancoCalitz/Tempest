/** A point on the Earth in decimal degrees (WGS84). */
export interface GeoPoint {
  /** Latitude, −90 (south) to 90 (north). */
  lat: number
  /** Longitude, −180 (west) to 180 (east). */
  lon: number
}

/** Wraps any longitude into [−180, 180). */
export function normalizeLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180
}

export function clampLat(lat: number): number {
  return Math.min(90, Math.max(-90, lat))
}

function hemisphere(value: number, positive: string, negative: string, digits: number): string {
  // Avoid "-0.00° N": anything that rounds to zero has no hemisphere, and
  // neither does the 180th meridian, which is both east and west.
  const rounded = Number(Math.abs(value).toFixed(digits))
  const suffix = rounded === 0 || (positive === 'E' && rounded === 180) ? '' : value > 0 ? ` ${positive}` : ` ${negative}`
  return `${rounded.toFixed(digits)}°${suffix}`
}

/** "33.92° S, 18.42° E" — hemisphere letters instead of signs, which are easy to misread. */
export function formatLatLon({ lat, lon }: GeoPoint, digits = 2): string {
  return `${hemisphere(clampLat(lat), 'N', 'S', digits)}, ${hemisphere(normalizeLon(lon), 'E', 'W', digits)}`
}
