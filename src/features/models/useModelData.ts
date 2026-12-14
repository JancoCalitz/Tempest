import { useEffect, useMemo, useState } from 'react'
import { WeatherServiceError, fetchModelForecast, fetchModelRun, MODELS } from '../../services/openMeteo'
import type { ModelForecast, ModelId, ModelRun } from '../../types/models'
import type { Place } from '../../types/weather'

export type Loadable<T> =
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'error'; message: string; retryAfter?: number }

const LOADING = { status: 'loading' } as const

function failure(err: unknown, fallback: string): Loadable<never> {
  return err instanceof WeatherServiceError
    ? { status: 'error', message: err.message, retryAfter: err.retryAfter }
    : { status: 'error', message: fallback }
}

/**
 * Results are stored under "<request>#<attempt>", so a new place or a retry
 * reads as loading until its own answer arrives, without resetting state
 * inside the effect.
 */
export function useModelForecast(place: Place, attempt: number): Loadable<ModelForecast> {
  const [results, setResults] = useState<Map<string, Loadable<ModelForecast>>>(() => new Map())
  const key = `${place.lat},${place.lon}#${attempt}`

  useEffect(() => {
    const controller = new AbortController()
    fetchModelForecast(place.lat, place.lon, controller.signal).then(
      (value) => setResults((m) => new Map(m).set(key, { status: 'ready', value })),
      (err: unknown) => {
        if (controller.signal.aborted) return
        setResults((m) => new Map(m).set(key, failure(err, 'The model forecasts could not be loaded.')))
      },
    )
    return () => controller.abort()
  }, [key, place.lat, place.lon])

  return results.get(key) ?? LOADING
}

/** Latest run of every model. Each loads on its own: one failure leaves the rest labelled. */
export function useModelRuns(attempt: number): Map<ModelId, Loadable<ModelRun>> {
  const [results, setResults] = useState<Map<string, Loadable<ModelRun>>>(() => new Map())

  useEffect(() => {
    const controller = new AbortController()
    for (const { id } of MODELS) {
      fetchModelRun(id, controller.signal).then(
        (value) => setResults((m) => new Map(m).set(`${id}#${attempt}`, { status: 'ready', value })),
        (err: unknown) => {
          if (controller.signal.aborted) return
          setResults((m) => new Map(m).set(`${id}#${attempt}`, failure(err, 'Run time unavailable.')))
        },
      )
    }
    return () => controller.abort()
  }, [attempt])

  return useMemo(
    () => new Map(MODELS.map(({ id }) => [id, results.get(`${id}#${attempt}`) ?? LOADING])),
    [results, attempt],
  )
}
