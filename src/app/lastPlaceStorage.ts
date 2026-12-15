import type { Place } from '../types/weather'
import { browserStorage } from '../utils/storage'
import { toPlace } from './savedPlacesStorage'

// The selected place, so a refresh or the next visit opens where you left off.
export const LAST_PLACE_KEY = 'tempest.lastPlace.v1'

export function loadLastPlace(storage: Pick<Storage, 'getItem'> | undefined = browserStorage()): Place | null {
  try {
    return toPlace(JSON.parse(storage?.getItem(LAST_PLACE_KEY) ?? 'null'))
  } catch {
    return null
  }
}

export function saveLastPlace(
  place: Place | null,
  storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined = browserStorage(),
) {
  try {
    if (place) storage?.setItem(LAST_PLACE_KEY, JSON.stringify(place))
    else storage?.removeItem(LAST_PLACE_KEY)
  } catch {
    // Storage blocked: the place lasts for this visit only.
  }
}
