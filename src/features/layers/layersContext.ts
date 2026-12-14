import { createContext, use } from 'react'
import type { GridField } from '../../types/weather'
import type { GridLayer } from './layerTypes'

export type GridState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; field: GridField }
  | { status: 'error'; message: string; retryAfter?: number }

export const PLAYBACK_SPEEDS = [1, 2, 4] as const
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number]

export const OPACITY_MIN = 0.2
export const OPACITY_DEFAULT = 0.7

export interface LayersValue {
  /** The forecast layer drawn on the globe, if any. One at a time keeps one legend. */
  active: GridLayer | null
  setActive: (id: string | null) => void
  opacity: number
  setOpacity: (opacity: number) => void
  /** Grid data for the active layer around the selected place. */
  grid: GridState
  retry: () => void
  /** Index into the grid's valid times; 0 when nothing is loaded. */
  timeIndex: number
  setTimeIndex: (index: number) => void
  playing: boolean
  setPlaying: (playing: boolean) => void
  speed: PlaybackSpeed
  setSpeed: (speed: PlaybackSpeed) => void
}

const noop = () => {}

export const LayersContext = createContext<LayersValue>({
  active: null,
  setActive: noop,
  opacity: OPACITY_DEFAULT,
  setOpacity: noop,
  grid: { status: 'idle' },
  retry: noop,
  timeIndex: 0,
  setTimeIndex: noop,
  playing: false,
  setPlaying: noop,
  speed: 1,
  setSpeed: noop,
})

export function useLayers(): LayersValue {
  return use(LayersContext)
}
