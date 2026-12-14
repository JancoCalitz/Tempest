import { useEffect, useState } from 'react'
import { fetchWarnings } from '../../services/warnings'
import type { SourceOutcome } from '../../types/warnings'
import type { Place } from '../../types/weather'

export type WarningsState = { status: 'loading' } | { status: 'ready'; outcomes: SourceOutcome[] }

/** Official warnings for a place. Per-source failures arrive inside the outcomes. */
export function useWarnings(place: Place, attempt: number): WarningsState {
  const [results, setResults] = useState<Map<string, SourceOutcome[]>>(() => new Map())
  const { lat, lon, countryCode } = place
  const key = `${lat},${lon},${countryCode ?? ''}#${attempt}`

  useEffect(() => {
    const controller = new AbortController()
    fetchWarnings({ lat, lon, countryCode, origin: 'search' }, controller.signal).then(
      (outcomes) => setResults((m) => new Map(m).set(key, outcomes)),
      () => {
        // Only an abort rejects: source failures are reported as outcomes.
      },
    )
    return () => controller.abort()
  }, [key, lat, lon, countryCode])

  const outcomes = results.get(key)
  return outcomes ? { status: 'ready', outcomes } : { status: 'loading' }
}
