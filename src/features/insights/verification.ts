import type { VerificationData } from '../../types/history'
import { dayKey } from '../../utils/time'

// Forecast verification: archived forecasts against ERA5 for the same hours.
// Only hours where both exist are compared, and the sample size is reported
// with every number.

export interface LeadScore {
  /** Days ahead the forecast was issued (N × 24 h before the valid time). */
  lead: number
  /** Hourly pairs compared. */
  pairs: number
  /** Local calendar days those pairs span. */
  days: number
  /** Mean absolute error, °C. */
  mae: number | null
  /** Mean error (forecast − reanalysis), °C: positive means forecasts ran warm. */
  bias: number | null
}

export interface VerificationSummary {
  scores: LeadScore[]
  /** First and last valid time with any pair. */
  from: Date | null
  to: Date | null
}

export function verify(data: VerificationData): VerificationSummary {
  let from: Date | null = null
  let to: Date | null = null
  const scores = data.forecasts.map((values, i): LeadScore => {
    let abs = 0
    let signed = 0
    let pairs = 0
    const days = new Set<string>()
    values.forEach((f, j) => {
      const r = data.reference[j]
      if (f === null || r === null) return
      abs += Math.abs(f - r)
      signed += f - r
      pairs++
      days.add(dayKey(data.times[j], data.timezone))
      if (!from || data.times[j] < from) from = data.times[j]
      if (!to || data.times[j] > to) to = data.times[j]
    })
    return {
      lead: i + 1,
      pairs,
      days: days.size,
      mae: pairs ? abs / pairs : null,
      bias: pairs ? signed / pairs : null,
    }
  })
  return { scores, from, to }
}
