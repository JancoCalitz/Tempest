import type { DaySummary } from './daySummary'

export interface SpotDays {
  key: string
  days: DaySummary[]
}

export interface ComparedDay {
  key: string
  /** One per spot, in order; null when the spot has no daylight hours of forecast that day. */
  days: (DaySummary | null)[]
  /** Keys of the spots with the longest window; empty when none has one or all are equal. */
  longest: string[]
}

/** Lines up each spot's days by local calendar date. */
export function compareDays(spots: SpotDays[], count: number): ComparedDay[] {
  const keys = [...new Set(spots.flatMap((s) => s.days.map((d) => d.key)))].sort().slice(0, count)
  return keys.map((key) => {
    const days = spots.map((s) => s.days.find((d) => d.key === key) ?? null)
    const hours = days.map((d) => d?.best?.hours ?? 0)
    const most = Math.max(...hours)
    const leaders = spots.filter((_, i) => hours[i] === most).map((s) => s.key)
    return { key, days, longest: most === 0 || leaders.length === spots.length ? [] : leaders }
  })
}
