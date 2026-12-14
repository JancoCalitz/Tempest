import { useEffect, useMemo, useState } from 'react'
import type { ForecastState } from '../../app/forecastContext'
import { placeKey } from '../../app/savedPlacesStorage'
import { WeatherServiceError, fetchForecast } from '../../services/openMeteo'
import type { Place } from '../../types/weather'

const LOADING: ForecastState = { status: 'loading' }

/**
 * Forecasts for several places, keyed by placeKey. Requests share the
 * service's 10-minute cache, so places already viewed cost nothing.
 * Bump `attempt` to retry failed ones.
 */
export function useForecasts(places: Place[], attempt = 0): Map<string, ForecastState> {
  const [results, setResults] = useState<Map<string, ForecastState>>(() => new Map())
  // A stable string identity, so a new array with the same places doesn't refetch.
  const keys = places.map(placeKey).join('|')

  useEffect(() => {
    if (!keys) return
    const controller = new AbortController()
    for (const key of keys.split('|')) {
      const [lat, lon] = key.split(',').map(Number)
      fetchForecast(lat, lon, controller.signal).then(
        (forecast) => setResults((m) => new Map(m).set(`${key}#${attempt}`, { status: 'ready', forecast })),
        (err: unknown) => {
          if (controller.signal.aborted) return
          const state: ForecastState =
            err instanceof WeatherServiceError
              ? { status: 'error', message: err.message, retryAfter: err.retryAfter }
              : { status: 'error', message: 'The forecast could not be loaded.' }
          setResults((m) => new Map(m).set(`${key}#${attempt}`, state))
        },
      )
    }
    return () => controller.abort()
  }, [keys, attempt])

  // Stable while nothing changes, so charts built from it don't re-render needlessly.
  return useMemo(
    () => new Map(keys ? keys.split('|').map((k) => [k, results.get(`${k}#${attempt}`) ?? LOADING]) : []),
    [keys, results, attempt],
  )
}
