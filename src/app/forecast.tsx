import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { WeatherServiceError, fetchForecast } from '../services/openMeteo'
import { ForecastContext, type ForecastState } from './forecastContext'
import { useSelection } from './selectionContext'

const IDLE: ForecastState = { status: 'idle' }
const LOADING: ForecastState = { status: 'loading' }

/** Loads the forecast whenever the selected place changes. One request, shared by every view. */
export function ForecastProvider({ children }: { children: ReactNode }) {
  const { selected } = useSelection()
  const [result, setResult] = useState<{ key: string; state: ForecastState } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const key = selected ? `${selected.lat},${selected.lon}#${attempt}` : null

  useEffect(() => {
    if (!selected || !key) return
    const controller = new AbortController()
    fetchForecast(selected.lat, selected.lon, controller.signal).then(
      (forecast) => setResult({ key, state: { status: 'ready', forecast } }),
      (err: unknown) => {
        if (controller.signal.aborted) return
        const state: ForecastState =
          err instanceof WeatherServiceError
            ? { status: 'error', message: err.message, retryAfter: err.retryAfter }
            : { status: 'error', message: 'The forecast could not be loaded.' }
        setResult({ key, state })
      },
    )
    return () => controller.abort()
  }, [selected, key])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  // Derived: anything not yet resolved for the current key is loading.
  const state: ForecastState = !key ? IDLE : result?.key === key ? result.state : LOADING
  const value = useMemo(() => ({ state, retry }), [state, retry])
  return <ForecastContext value={value}>{children}</ForecastContext>
}
