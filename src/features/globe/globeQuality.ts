import { useSyncExternalStore } from 'react'
import { browserStorage } from '../../utils/storage'

/** Rendering detail for the globe. Reduced trades sharpness and shading for speed on weaker devices. */
export type GlobeQuality = 'standard' | 'reduced'

export interface QualitySettings {
  /** Fraction of the browser-recommended drawing-buffer resolution. */
  resolutionScale: number
  /** Cesium terrain/imagery tile refinement threshold (higher = fewer, coarser tiles). */
  maximumScreenSpaceError: number
  msaaSamples: number
  /** Day/night shading, ground and sky atmosphere. */
  shading: boolean
}

export const QUALITY_SETTINGS: Record<GlobeQuality, QualitySettings> = {
  standard: { resolutionScale: 1, maximumScreenSpaceError: 2, msaaSamples: 4, shading: true },
  reduced: { resolutionScale: 0.75, maximumScreenSpaceError: 4, msaaSamples: 1, shading: false },
}

// Stored in this browser only (localStorage).
export const GLOBE_QUALITY_KEY = 'tempest.globeQuality.v1'

export function loadGlobeQuality(storage: Pick<Storage, 'getItem'> | undefined = browserStorage()): GlobeQuality {
  try {
    return storage?.getItem(GLOBE_QUALITY_KEY) === 'reduced' ? 'reduced' : 'standard'
  } catch {
    return 'standard'
  }
}

const listeners = new Set<() => void>()
let current: GlobeQuality | null = null

function snapshot(): GlobeQuality {
  current ??= loadGlobeQuality()
  return current
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (e: StorageEvent) => {
    if (e.key !== GLOBE_QUALITY_KEY) return
    current = loadGlobeQuality()
    listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

export function setGlobeQuality(next: GlobeQuality) {
  current = next
  try {
    browserStorage()?.setItem(GLOBE_QUALITY_KEY, next)
  } catch {
    // Storage blocked: the choice lasts for this visit only.
  }
  for (const l of listeners) l()
}

/** For tests: forget the cached value so the next read comes from storage. */
export function resetGlobeQualityCache() {
  current = null
}

export function useGlobeQuality(): GlobeQuality {
  return useSyncExternalStore(subscribe, snapshot, () => 'standard')
}
