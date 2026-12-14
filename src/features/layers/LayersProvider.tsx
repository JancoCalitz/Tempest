import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSelection } from '../../app/selectionContext'
import { WeatherServiceError, fetchGrid, gridCentre } from '../../services/openMeteo'
import type { GridField } from '../../types/weather'
import { gridLayer } from './layerCatalog'
import {
  LayersContext,
  OPACITY_DEFAULT,
  OPACITY_MIN,
  type GridState,
  type LayersValue,
  type PlaybackSpeed,
} from './layersContext'

const IDLE: GridState = { status: 'idle' }
const LOADING: GridState = { status: 'loading' }

/**
 * Layer and timeline state. The grid is only requested while a layer is on
 * and a place is selected: each grid costs ~120 Open-Meteo calls.
 */
export function LayersProvider({ children }: { children: ReactNode }) {
  const { selected } = useSelection()
  const [activeId, setActiveId] = useState<string | null>(null)
  const [opacity, setOpacityState] = useState(OPACITY_DEFAULT)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ key: string; state: GridState } | null>(null)
  // The chosen valid time (ms), not an index, so it survives a grid refresh.
  const [validTime, setValidTime] = useState<number | null>(null)
  const [playing, setPlayingState] = useState(false)
  const [speed, setSpeed] = useState<PlaybackSpeed>(1)

  const active = gridLayer(activeId)
  const centre = selected ? gridCentre(selected.lat, selected.lon) : null
  const key = active && centre ? `${centre.lat},${centre.lon}#${attempt}` : null

  useEffect(() => {
    if (!key || !selected) return
    const controller = new AbortController()
    fetchGrid(selected.lat, selected.lon, controller.signal).then(
      (field) => setResult({ key, state: { status: 'ready', field } }),
      (err: unknown) => {
        if (controller.signal.aborted) return
        const state: GridState =
          err instanceof WeatherServiceError
            ? { status: 'error', message: err.message, retryAfter: err.retryAfter }
            : { status: 'error', message: 'The forecast grid could not be loaded.' }
        setResult({ key, state })
      },
    )
    return () => controller.abort()
  }, [key, selected])

  const grid: GridState = !key ? IDLE : result?.key === key ? result.state : LOADING
  const field: GridField | null = grid.status === 'ready' ? grid.field : null
  const count = field?.times.length ?? 0
  const found = field && validTime !== null ? field.times.findIndex((t) => t.getTime() === validTime) : -1
  const timeIndex = found >= 0 ? found : 0
  // Playback only runs over loaded data.
  const isPlaying = playing && count > 1

  const setTimeIndex = useCallback(
    (index: number) => {
      if (!field) return
      const i = Math.max(0, Math.min(field.times.length - 1, Math.round(index)))
      setValidTime(field.times[i].getTime())
    },
    [field],
  )

  const setPlaying = useCallback(
    (next: boolean) => {
      // Play from the start when at the end, like any media control.
      if (next && field && timeIndex >= field.times.length - 1) setValidTime(field.times[0].getTime())
      setPlayingState(next)
    },
    [field, timeIndex],
  )

  useEffect(() => {
    if (!isPlaying || !field) return
    const id = window.setInterval(() => {
      setValidTime((current) => {
        const i = current === null ? 0 : field.times.findIndex((t) => t.getTime() === current)
        const next = i + 1
        if (next >= field.times.length) {
          setPlayingState(false)
          return current
        }
        return field.times[next].getTime()
      })
    }, 1000 / speed)
    return () => window.clearInterval(id)
  }, [isPlaying, field, speed])

  const setActive = useCallback((id: string | null) => {
    setActiveId(id)
    if (id === null) setPlayingState(false)
  }, [])

  const setOpacity = useCallback((o: number) => setOpacityState(Math.max(OPACITY_MIN, Math.min(1, o))), [])
  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  const value = useMemo<LayersValue>(
    () => ({
      active,
      setActive,
      opacity,
      setOpacity,
      grid,
      retry,
      timeIndex,
      setTimeIndex,
      playing: isPlaying,
      setPlaying,
      speed,
      setSpeed,
    }),
    [active, setActive, opacity, setOpacity, grid, retry, timeIndex, setTimeIndex, isPlaying, setPlaying, speed],
  )

  return <LayersContext value={value}>{children}</LayersContext>
}
