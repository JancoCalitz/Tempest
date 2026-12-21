import { useCallback, useEffect, useState } from 'react'
import { MIN_QUERY_LENGTH, WeatherServiceError } from '../../services/openMeteo'
import { findPlaces, type FoundPlaces, type Near } from './findPlaces'

export type SearchState =
  | { status: 'idle' }
  | { status: 'loading'; query: string }
  | { status: 'done'; query: string; results: FoundPlaces }
  | { status: 'error'; query: string; message: string }

const IDLE: SearchState = { status: 'idle' }

/** Wait for a pause in typing before hitting the geocoder. */
export const SEARCH_DEBOUNCE_MS = 300

/**
 * Debounced, cancellable place search. Only the latest query's response is
 * ever shown; stale responses are aborted. Streets near `near` come first.
 */
export function usePlaceSearch(query: string, near: Near | null): { state: SearchState; retry: () => void } {
  const [state, setState] = useState<SearchState>({ status: 'idle' })
  const [attempt, setAttempt] = useState(0)
  const q = query.trim()
  const nearLat = near?.lat ?? null
  const nearLon = near?.lon ?? null
  const country = near?.countryCode
  const tooShort = q.length < MIN_QUERY_LENGTH

  useEffect(() => {
    if (tooShort) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setState({ status: 'loading', query: q })
      const show = (results: FoundPlaces) => {
        if (!controller.signal.aborted) setState({ status: 'done', query: q, results })
      }
      findPlaces(q, nearLat !== null && nearLon !== null ? { lat: nearLat, lon: nearLon, countryCode: country } : null, controller.signal, show).then(
        show,
        (err: unknown) => {
          if (controller.signal.aborted) return
          const message =
            err instanceof WeatherServiceError ? err.message : 'Search failed unexpectedly.'
          setState({ status: 'error', query: q, message })
        },
      )
    }, SEARCH_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [q, nearLat, nearLon, country, attempt, tooShort])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  // Too-short queries are idle by definition; no need to store that.
  return { state: tooShort ? IDLE : state, retry }
}
