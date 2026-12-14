import type { DailyPoint, HourlyPoint } from '../types/weather'

/**
 * Hours from the one containing `now` onward. The provider's hourly series
 * starts at local midnight, so earlier hours of today are skipped.
 */
export function upcomingHours(hourly: HourlyPoint[], now: Date, count: number): HourlyPoint[] {
  const hourStart = now.getTime() - (now.getTime() % 3_600_000)
  return hourly.filter((h) => h.time.getTime() >= hourStart).slice(0, count)
}

/**
 * Lead time (in days, today = 0) from which daily values are shown as lower
 * confidence. Deterministic forecast skill generally falls off within about a
 * week; this marks the boundary rather than claiming a specific accuracy.
 */
export const LOWER_CONFIDENCE_FROM_DAY = 7

export function splitByConfidence(daily: DailyPoint[]): { nearTerm: DailyPoint[]; extended: DailyPoint[] } {
  return {
    nearTerm: daily.slice(0, LOWER_CONFIDENCE_FROM_DAY),
    extended: daily.slice(LOWER_CONFIDENCE_FROM_DAY),
  }
}
