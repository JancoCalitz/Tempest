import type { ReactNode } from 'react'
import { useForecast } from '../../app/forecastContext'
import { ErrorState, LoadingState } from '../../components/States'
import type { Forecast } from '../../types/weather'

interface WeatherStatusProps {
  /** Rendered once the forecast has loaded. */
  children: (forecast: Forecast) => ReactNode
  /** Shown when no place is selected. */
  idle?: ReactNode
}

/** Loading, error and idle handling around anything that needs the forecast. */
export function WeatherStatus({ children, idle = null }: WeatherStatusProps) {
  const { state, retry } = useForecast()
  switch (state.status) {
    case 'idle':
      return idle
    case 'loading':
      return <LoadingState label="Loading weather for this location" />
    case 'error':
      return (
        <ErrorState
          title="Weather unavailable"
          message={
            state.retryAfter
              ? `${state.message} Wait about ${state.retryAfter} seconds.`
              : state.message
          }
          onRetry={retry}
        />
      )
    case 'ready':
      return children(state.forecast)
  }
}
