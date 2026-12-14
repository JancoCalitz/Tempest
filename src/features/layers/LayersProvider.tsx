import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSelection } from '../../app/selectionContext'
import { fetchImageFrames, latestObserved, type ImageFrames } from '../../services/librewxr'
import { WeatherServiceError, fetchGrid, fetchHailGrid, gridCentre } from '../../services/openMeteo'
import { fetchSawsCopy } from '../../services/warnings'
import type { GridField } from '../../types/weather'
import { gridLayer, imageLayer } from './layerCatalog'
import {
  LayersContext,
  OPACITY_DEFAULT,
  OPACITY_MIN,
  type GridState,
  type ImageryState,
  type LayersValue,
  type PlaybackSpeed,
  type TimelineStep,
  type WarningAreasState,
} from './layersContext'

const IDLE: GridState = { status: 'idle' }
const LOADING: GridState = { status: 'loading' }
const WARNINGS_OFF: WarningAreasState = { status: 'off' }

/** How often the frame list is reloaded while an image layer is on (new frames every 10 min). */
export const IMAGERY_REFRESH_MS = 5 * 60_000

function failure(err: unknown, fallback: string): { message: string; retryAfter?: number } {
  return err instanceof WeatherServiceError ? { message: err.message, retryAfter: err.retryAfter } : { message: fallback }
}

/**
 * Layer and timeline state. The grid is only requested while a forecast layer
 * is on and a place is selected (each grid costs ~120 Open-Meteo calls); the
 * imagery frame list only while an image layer is on.
 */
export function LayersProvider({ children }: { children: ReactNode }) {
  const { selected } = useSelection()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [opacity, setOpacityState] = useState(OPACITY_DEFAULT)
  const [lightning, setLightning] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ key: string; state: GridState } | null>(null)
  const [frames, setFrames] = useState<{ data: ImageFrames | null; error?: { message: string; retryAfter?: number } }>({
    data: null,
  })
  // The chosen time (ms), not an index, so it survives a refresh; null follows the default.
  const [validTime, setValidTime] = useState<number | null>(null)
  const [warningsOn, setWarningsOn] = useState(false)
  const [warningsResult, setWarningsResult] = useState<WarningAreasState>({ status: 'loading' })
  const [playing, setPlayingState] = useState(false)
  const [speed, setSpeed] = useState<PlaybackSpeed>(1)

  const active = gridLayer(selectedId)
  const image = imageLayer(selectedId)
  const centre = selected ? gridCentre(selected.lat, selected.lon) : null
  // The hail index has its own, larger request; the other grid layers share one.
  const hail = active?.variable === 'hail'
  const key = active && centre ? `${hail ? 'hail:' : ''}${centre.lat},${centre.lon}#${attempt}` : null

  useEffect(() => {
    if (!key || !selected) return
    const controller = new AbortController()
    const load = key.startsWith('hail:') ? fetchHailGrid : fetchGrid
    load(selected.lat, selected.lon, controller.signal).then(
      (field) => setResult({ key, state: { status: 'ready', field } }),
      (err: unknown) => {
        if (controller.signal.aborted) return
        setResult({ key, state: { status: 'error', ...failure(err, 'The forecast grid could not be loaded.') } })
      },
    )
    return () => controller.abort()
  }, [key, selected])

  // Image frames: load when an image layer is chosen, then reload on a timer.
  const wantFrames = image !== null
  useEffect(() => {
    if (!wantFrames) return
    let controller = new AbortController()
    const load = () => {
      controller.abort()
      controller = new AbortController()
      const { signal } = controller
      fetchImageFrames(signal).then(
        (data) => setFrames({ data }),
        (err: unknown) => {
          if (signal.aborted) return
          // Keep the last good frames (labelled with their time) rather than blanking the layer.
          setFrames((prev) => ({ data: prev.data, error: failure(err, 'The rain and satellite frames could not be loaded.') }))
        },
      )
    }
    load()
    const id = window.setInterval(load, IMAGERY_REFRESH_MS)
    return () => {
      window.clearInterval(id)
      controller.abort()
    }
  }, [wantFrames, attempt])

  // Warning areas: load when switched on, then reload with the published copy.
  useEffect(() => {
    if (!warningsOn) return
    let controller = new AbortController()
    const load = () => {
      controller.abort()
      controller = new AbortController()
      const { signal } = controller
      fetchSawsCopy(signal).then(
        (copy) => setWarningsResult({ status: 'ready', copy }),
        (err: unknown) => {
          if (signal.aborted) return
          setWarningsResult({ status: 'error', ...failure(err, 'The SAWS warning areas could not be loaded.') })
        },
      )
    }
    load()
    const id = window.setInterval(load, IMAGERY_REFRESH_MS)
    return () => {
      window.clearInterval(id)
      controller.abort()
    }
  }, [warningsOn, attempt])
  const warningAreas: WarningAreasState = warningsOn ? warningsResult : WARNINGS_OFF
  const setWarningAreas = useCallback((on: boolean) => {
    if (on) setWarningsResult({ status: 'loading' })
    setWarningsOn(on)
  }, [])

  const grid: GridState = !key ? IDLE : result?.key === key ? result.state : LOADING
  const field: GridField | null = grid.status === 'ready' ? grid.field : null

  const imagery = useMemo<ImageryState>(() => {
    if (!image) return { status: 'idle' }
    const list = frames.data ? frames.data[image.product] : null
    if (list && list.length > 0 && frames.data) {
      return { status: 'ready', frames: list, retrievedAt: frames.data.retrievedAt, refreshError: frames.error?.message }
    }
    if (frames.error) return { status: 'error', ...frames.error }
    if (list) return { status: 'error', message: 'LibreWXR has no frames for this layer right now.' }
    return { status: 'loading' }
  }, [image, frames])

  const steps = useMemo<TimelineStep[]>(() => {
    if (image) {
      return imagery.status === 'ready'
        ? imagery.frames.map((f) => ({ time: f.time, kind: f.kind === 'nowcast' ? 'nowcast' : 'observation' }))
        : []
    }
    return active && field ? field.times.map((time) => ({ time, kind: active.kind })) : []
  }, [image, imagery, active, field])

  const count = steps.length
  const found = validTime !== null ? steps.findIndex((s) => s.time.getTime() === validTime) : -1
  // Default: the newest observation for imagery, the current hour for forecasts.
  const fallback = image && imagery.status === 'ready' ? Math.max(0, latestObserved(imagery.frames)) : 0
  const timeIndex = found >= 0 ? found : fallback
  // Playback only runs over loaded data.
  const isPlaying = playing && count > 1

  const setTimeIndex = useCallback(
    (index: number) => {
      if (steps.length === 0) return
      const i = Math.max(0, Math.min(steps.length - 1, Math.round(index)))
      setValidTime(steps[i].time.getTime())
    },
    [steps],
  )

  const setPlaying = useCallback(
    (next: boolean) => {
      // Play from the start when at the end, like any media control.
      if (next && steps.length > 0 && timeIndex >= steps.length - 1) setValidTime(steps[0].time.getTime())
      setPlayingState(next)
    },
    [steps, timeIndex],
  )

  useEffect(() => {
    if (!isPlaying || steps.length === 0) return
    const id = window.setInterval(() => {
      setValidTime((current) => {
        const i = current === null ? fallback : steps.findIndex((s) => s.time.getTime() === current)
        const next = i + 1
        if (next >= steps.length) {
          setPlayingState(false)
          return current
        }
        return steps[next].time.getTime()
      })
    }, 1000 / speed)
    return () => window.clearInterval(id)
  }, [isPlaying, steps, speed, fallback])

  const setActive = useCallback(
    (id: string | null) => {
      // A different kind of layer has a different time axis: start from its default.
      const kind = (x: string | null) => (imageLayer(x) ? 'image' : gridLayer(x) ? 'grid' : null)
      if (kind(selectedId) !== kind(id)) {
        setValidTime(null)
        setPlayingState(false)
      }
      setSelectedId(id)
      if (id === null) setPlayingState(false)
    },
    [selectedId],
  )

  const setOpacity = useCallback((o: number) => setOpacityState(Math.max(OPACITY_MIN, Math.min(1, o))), [])
  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  const value = useMemo<LayersValue>(
    () => ({
      selectedId,
      setActive,
      active,
      image,
      opacity,
      setOpacity,
      grid,
      imagery,
      lightning,
      setLightning,
      retry,
      warningAreas,
      setWarningAreas,
      steps,
      timeIndex,
      setTimeIndex,
      playing: isPlaying,
      setPlaying,
      speed,
      setSpeed,
    }),
    [selectedId, setActive, active, image, opacity, setOpacity, grid, imagery, lightning, retry, warningAreas, setWarningAreas, steps, timeIndex, setTimeIndex, isPlaying, setPlaying, speed],
  )

  return <LayersContext value={value}>{children}</LayersContext>
}
