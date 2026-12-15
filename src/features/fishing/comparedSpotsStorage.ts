/** Which saved spots were last compared, so inland places stay unticked. */
export const COMPARED_SPOTS_KEY = 'tempest.comparedSpots.v1'

export function loadComparedSpots(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(COMPARED_SPOTS_KEY) ?? '[]')
    return Array.isArray(raw) ? raw.filter((k) => typeof k === 'string') : []
  } catch {
    return []
  }
}

export function saveComparedSpots(keys: string[]): void {
  try {
    localStorage.setItem(COMPARED_SPOTS_KEY, JSON.stringify(keys))
  } catch {
    // Storage blocked or full: the choice just isn't remembered.
  }
}
