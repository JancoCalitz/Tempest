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
