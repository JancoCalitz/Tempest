import { useEffect, useEffectEvent, useState } from 'react'
import { WeatherServiceError } from '../../services/openMeteo'

export type Loaded<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'error'; message: string; retryAfter?: number }

/**
 * Runs `load` whenever `key` changes; a null key means "not requested".
 * Results are stored per key, so a new key reads as loading until its own
 * answer arrives and an old answer can never show under a new key.
 */
export function useLoad<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>): Loaded<T> {
  const [results, setResults] = useState<Map<string, Loaded<T>>>(() => new Map())
  const run = useEffectEvent((signal: AbortSignal) => load(signal))

  useEffect(() => {
    if (key === null) return
    const controller = new AbortController()
    run(controller.signal).then(
      (value) => setResults((m) => new Map(m).set(key, { status: 'ready', value })),
      (err: unknown) => {
        if (controller.signal.aborted) return
        const state: Loaded<T> =
          err instanceof WeatherServiceError
            ? { status: 'error', message: err.message, retryAfter: err.retryAfter }
            : { status: 'error', message: 'The data could not be loaded.' }
        setResults((m) => new Map(m).set(key, state))
      },
    )
    return () => controller.abort()
  }, [key])

  if (key === null) return { status: 'idle' }
  return results.get(key) ?? { status: 'loading' }
}
