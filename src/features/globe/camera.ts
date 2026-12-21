import { GRID_SIZE, GRID_SPACING, gridCentre } from '../../services/openMeteo'
import type { GeoBounds } from '../../types/weather'
import { normalizeLon } from '../../utils/geo'

/** Camera height (m) used when flying to a point picked on the globe from far out. */
export const REGION_HEIGHT = 6_000_000
/** Camera height (m) over a searched place: the town and the land and sea around it fill the view. */
export const PLACE_HEIGHT = 40_000
/** Closer for finer search results: a suburb, or a street and the blocks around it. */
export const DETAIL_HEIGHT = { suburb: 12_000, address: 3_000 }

/**
 * What the globe is showing around the selected place, which sets how close the camera should come:
 * the place itself, or a picture that only has detail down to a certain scale.
 */
export type GlobeFocus = 'place' | 'rain' | 'satellite' | 'grid'

/**
 * Lowest useful camera height (m) for each focus. Rain-radar tiles stop at zoom 7 (about 1 km a pixel)
 * and satellite at zoom 6, so closer than this they only blur. The forecast grid is framed instead.
 */
export const FOCUS_HEIGHT: Record<Exclude<GlobeFocus, 'grid'>, number> = {
  place: PLACE_HEIGHT,
  rain: 400_000,
  satellite: 1_000_000,
}

/** The forecast grid's area around a point, with a margin of `margin` degrees so its outline shows. */
export function gridBox(lat: number, lon: number, margin = 1): GeoBounds {
  const c = gridCentre(lat, lon)
  const half = ((GRID_SIZE - 1) / 2) * GRID_SPACING + GRID_SPACING / 2 + margin
  return {
    west: normalizeLon(c.lon - half),
    east: normalizeLon(c.lon + half),
    south: Math.max(-90, c.lat - half),
    north: Math.min(90, c.lat + half),
  }
}

/**
 * Height to fly to when a point is selected. A place found by search, link or location gets the
 * height that suits it, from a whole town down to one street. A point picked on the globe only
 * comes in to regional scale, and never pulls back out, so a tap doesn't suddenly plunge the view.
 */
export function selectionHeight(
  currentHeight: number,
  origin?: 'search' | 'globe' | 'device',
  focus: Exclude<GlobeFocus, 'grid'> = 'place',
  detail?: 'suburb' | 'address',
): number {
  if (origin === 'globe') return Math.min(currentHeight, REGION_HEIGHT)
  return focus === 'place' && detail ? DETAIL_HEIGHT[detail] : FOCUS_HEIGHT[focus]
}

export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false
}

/**
 * Camera flight duration in seconds; instant when the user asks for reduced motion.
 * A long drop (from the whole globe to a town) gets more time, so it reads as a flight, not a jump.
 */
export function flightDuration(fromHeight = 0, toHeight = 0): number {
  if (prefersReducedMotion()) return 0
  return toHeight > 0 && fromHeight / toHeight > 50 ? 2.5 : 1.2
}

/** Closest and farthest the camera may get (m above the ellipsoid). */
export const MIN_HEIGHT = 1_000
/** With a layer or warning areas on: they float up to 1.5 km up, and show nothing finer than this. */
export const LAYER_MIN_HEIGHT = 25_000
export const MAX_HEIGHT = 40_000_000

/**
 * Height (m) to float markers at. Far out they need clearance from the globe's coarse mesh; close in
 * they must sit near the ground, or they drift off their spot as the view moves.
 */
export function markerHeight(cameraHeight: number, layered = false): number {
  // Above any layer, so a filled cell never hides them.
  if (layered) return 2_500
  return Math.min(2_500, Math.max(10, cameraHeight * 0.01))
}

/** Height after one zoom step (buttons and +/− keys), within the allowed range. */
export function zoomStepHeight(height: number, direction: 'in' | 'out', min = MIN_HEIGHT): number {
  const next = direction === 'in' ? height * 0.5 : height * 2
  return Math.min(MAX_HEIGHT, Math.max(min, next))
}

/**
 * Rotation per arrow-key press, in radians. Proportional to height so a key
 * press moves the view by a similar on-screen distance at any zoom level.
 */
export function rotationStep(height: number): number {
  return Math.min(0.3, Math.max(0.00001, (height / 6_371_000) * 0.08))
}
