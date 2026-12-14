import { createContext, use } from 'react'
import type { Forecast } from '../types/weather'

export type ForecastState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; forecast: Forecast }
  | { status: 'error'; message: string; retryAfter?: number }

export interface ForecastValue {
  state: ForecastState
  retry: () => void
}

export const ForecastContext = createContext<ForecastValue>({ state: { status: 'idle' }, retry: () => {} })

/** Forecast for the currently selected place. */
export function useForecast(): ForecastValue {
  return use(ForecastContext)
}
