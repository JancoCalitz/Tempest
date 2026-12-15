import { useEffect, useMemo, useState } from 'react'
import { placeKey } from '../../app/savedPlacesStorage'
import { fetchMarine } from '../../services/marine'
import { WeatherServiceError } from '../../services/openMeteo'
import { fetchSawsCopy, type SawsCopy } from '../../services/warnings'
import type { MarineForecast } from '../../types/marine'
import type { Forecast, Place } from '../../types/weather'
import { useForecasts } from '../compare/useForecasts'

export type SpotState =
  | { status: 'loading' }
  | { status: 'ready'; forecast: Forecast; marine: MarineForecast }
  | { status: 'error'; message: string }

type MarineState = { status: 'ready'; marine: MarineForecast } | { status: 'error'; message: string }

/** Weather and sea forecasts for several places, keyed by placeKey. Bump `attempt` to retry. */
export function useSpots(places: Place[], attempt: number): Map<string, SpotState> {
  const forecasts = useForecasts(places, attempt)
  const [results, setResults] = useState<Map<string, MarineState>>(() => new Map())
  // A stable string identity, so a new array with the same places doesn't refetch.
  const keys = places.map(placeKey).join('|')

  useEffect(() => {
    if (!keys) return
    const controller = new AbortController()
    for (const key of keys.split('|')) {
      const [lat, lon] = key.split(',').map(Number)
      const done = (state: MarineState) => setResults((m) => new Map(m).set(`${key}#${attempt}`, state))
      fetchMarine(lat, lon, controller.signal).then(
        (marine) => done({ status: 'ready', marine }),
        (err: unknown) => {
          if (controller.signal.aborted) return
          done({
            status: 'error',
            message: err instanceof WeatherServiceError ? err.message : 'The sea forecast could not be loaded.',
          })
        },
      )
    }
    return () => controller.abort()
  }, [keys, attempt])

  return useMemo(() => {
    const spots = new Map<string, SpotState>()
    for (const [key, f] of forecasts) {
      const m = results.get(`${key}#${attempt}`)
      if (f.status === 'error') spots.set(key, { status: 'error', message: f.message })
      else if (m?.status === 'error') spots.set(key, m)
      else if (f.status === 'ready' && m) spots.set(key, { status: 'ready', forecast: f.forecast, marine: m.marine })
      else spots.set(key, { status: 'loading' })
    }
    return spots
  }, [forecasts, results, attempt])
}

export type SawsState = { status: 'unused' | 'loading' | 'error' } | { status: 'ready'; copy: SawsCopy }

/** The SAWS warnings, read once for all spots. */
export function useSawsCopy(wanted: boolean, attempt: number): SawsState {
  const [result, setResult] = useState<{ attempt: number; state: SawsState } | null>(null)
  useEffect(() => {
    if (!wanted) return
    const controller = new AbortController()
    fetchSawsCopy(controller.signal).then(
      (copy) => setResult({ attempt, state: { status: 'ready', copy } }),
      () => {
        if (!controller.signal.aborted) setResult({ attempt, state: { status: 'error' } })
      },
    )
    return () => controller.abort()
  }, [wanted, attempt])
  if (!wanted) return { status: 'unused' }
  return result?.attempt === attempt ? result.state : { status: 'loading' }
}
