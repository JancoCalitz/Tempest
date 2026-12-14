/** Camera height (m) used when flying to a selected point from far out. */
export const REGION_HEIGHT = 6_000_000

/**
 * Height to fly to when a point is selected: zoom in to regional scale from a
 * global view, but never pull back out if the user is already closer.
 */
export function selectionHeight(currentHeight: number): number {
  return Math.min(currentHeight, REGION_HEIGHT)
}

export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false
}

/** Camera flight duration in seconds; instant when the user asks for reduced motion. */
export function flightDuration(): number {
  return prefersReducedMotion() ? 0 : 1.2
}

/** Closest and farthest the camera may get (m above the ellipsoid). */
export const MIN_HEIGHT = 25_000
export const MAX_HEIGHT = 40_000_000

/** Height after one zoom step (buttons and +/− keys), within the allowed range. */
export function zoomStepHeight(height: number, direction: 'in' | 'out'): number {
  const next = direction === 'in' ? height * 0.5 : height * 2
  return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, next))
}

/**
 * Rotation per arrow-key press, in radians. Proportional to height so a key
 * press moves the view by a similar on-screen distance at any zoom level.
 */
export function rotationStep(height: number): number {
  return Math.min(0.3, Math.max(0.0005, (height / 6_371_000) * 0.08))
}
