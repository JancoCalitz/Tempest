import { createContext, use } from 'react'
import type { ImageFrame } from '../../services/librewxr'
import type { SawsCopy } from '../../services/warnings'
import type { GridField } from '../../types/weather'
import type { DataKind, GridLayer, ImageLayer } from './layerTypes'

export type GridState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; field: GridField }
  | { status: 'error'; message: string; retryAfter?: number }

export type ImageryState =
  | { status: 'idle' }
  | { status: 'loading' }
  /** refreshError: the last reload failed; the frames shown are from retrievedAt. */
  | { status: 'ready'; frames: ImageFrame[]; retrievedAt: Date; refreshError?: string }
  | { status: 'error'; message: string; retryAfter?: number }

export type WarningAreasState =
  | { status: 'off' }
  | { status: 'loading' }
  | { status: 'ready'; copy: SawsCopy }
  | { status: 'error'; message: string }

/** One step of the timeline, whatever the layer. */
export interface TimelineStep {
  time: Date
  kind: DataKind
}

export const PLAYBACK_SPEEDS = [1, 2, 4] as const
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number]

export const OPACITY_MIN = 0.2
export const OPACITY_DEFAULT = 0.7

export interface LayersValue {
  /** The chosen layer's id; one layer at a time keeps one legend and one timeline. */
  selectedId: string | null
  setActive: (id: string | null) => void
  /** The chosen layer when it is a forecast-grid layer. */
  active: GridLayer | null
  /** The chosen layer when it is an imagery layer (rain now, satellite). */
  image: ImageLayer | null
  opacity: number
  setOpacity: (opacity: number) => void
  /** Grid data for the active layer around the selected place. */
  grid: GridState
  /** Frames for the image layer. */
  imagery: ImageryState
  /** Lightning dots drawn on rain frames. */
  lightning: boolean
  setLightning: (on: boolean) => void
  retry: () => void
  /** Official warning areas (SAWS) drawn on the globe, independent of the layer. */
  warningAreas: WarningAreasState
  setWarningAreas: (on: boolean) => void
  /** What the timeline steps through for the chosen layer; empty until loaded. */
  steps: TimelineStep[]
  /** Index into steps; 0 when nothing is loaded. */
  timeIndex: number
  setTimeIndex: (index: number) => void
  playing: boolean
  setPlaying: (playing: boolean) => void
  speed: PlaybackSpeed
  setSpeed: (speed: PlaybackSpeed) => void
}

const noop = () => {}

export const LayersContext = createContext<LayersValue>({
  selectedId: null,
  setActive: noop,
  active: null,
  image: null,
  opacity: OPACITY_DEFAULT,
  setOpacity: noop,
  grid: { status: 'idle' },
  imagery: { status: 'idle' },
  lightning: true,
  setLightning: noop,
  retry: noop,
  warningAreas: { status: 'off' },
  setWarningAreas: noop,
  steps: [],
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
