import type { HailForecast } from '../../types/weather'
import { SHIP_FAVOURABLE, SHIP_VERY_HIGH, type HailEstimate } from '../../utils/hail'
import { dayKey } from '../../utils/time'

export type HailLevel = 'low' | 'favourable' | 'very-high'

/** SPC's reading points, in words, so the level never depends on colour. */
export const HAIL_LEVEL_TEXT: Record<HailLevel, string> = {
  low: 'Not favourable',
  favourable: 'Favourable',
  'very-high': 'Very favourable',
}

export function hailLevel(ship: number): HailLevel {
  return ship >= SHIP_VERY_HIGH ? 'very-high' : ship >= SHIP_FAVOURABLE ? 'favourable' : 'low'
}

export interface HailHour {
  time: Date
  estimate: HailEstimate
}

export interface HailDay {
  key: string
  /** First hour of the day in the forecast, for labelling. */
  start: Date
  /** Highest hour of the day; null when no hour had a value. */
  peak: HailHour | null
  /** Hours in the day without a value. */
  missing: number
  hours: number
}

export interface HailSummary {
  /** Hours from the current hour on. */
  hours: number
  /** Hours without a value. */
  missing: number
  peak: HailHour | null
  days: HailDay[]
}

/** Highest index overall and per local day, from the current hour on. Missing hours are counted, not zeroed. */
export function summariseHail(forecast: HailForecast, now: Date, timeZone: string): HailSummary {
  const from = now.getTime() - 3_600_000
  const days: HailDay[] = []
  let peak: HailHour | null = null
  let hours = 0
  let missing = 0
  forecast.times.forEach((time, i) => {
    if (time.getTime() <= from) return
    hours++
    const key = dayKey(time, timeZone)
    let day = days.at(-1)
    if (!day || day.key !== key) {
      day = { key, start: time, peak: null, missing: 0, hours: 0 }
      days.push(day)
    }
    day.hours++
    const estimate = forecast.estimates[i]
    if (!estimate) {
      day.missing++
      missing++
      return
    }
    if (!day.peak || estimate.ship > day.peak.estimate.ship) day.peak = { time, estimate }
    if (!peak || estimate.ship > peak.estimate.ship) peak = { time, estimate }
  })
  return { hours, missing, peak, days }
}
