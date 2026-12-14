import type { ReactNode } from 'react'
import { useForecast } from '../../app/forecastContext'
import { ErrorState, LoadingState } from '../../components/States'
import type { Forecast } from '../../types/weather'

interface WeatherStatusProps {
  /** Rendered once the forecast has loaded. */
  children: (forecast: Forecast) => ReactNode
  /** Shown when no place is selected. */
  idle?: ReactNode
  /** Wraps the loading and error states (e.g. in a panel section). */
  wrap?: (node: ReactNode) => ReactNode
}

/** Loading, error and idle handling around anything that needs the forecast. */
export function WeatherStatus({ children, idle = null, wrap = (n) => n }: WeatherStatusProps) {
  const { state, retry } = useForecast()
  switch (state.status) {
    case 'idle':
      return idle
    case 'loading':
      return wrap(<LoadingState label="Loading weather for this location" />)
    case 'error':
      return wrap(
        <ErrorState
          title="Weather unavailable"
          message={
            state.retryAfter
              ? `${state.message} Wait about ${state.retryAfter} seconds.`
              : state.message
          }
          onRetry={retry}
        />,
      )
    case 'ready':
      return children(state.forecast)
  }
}
