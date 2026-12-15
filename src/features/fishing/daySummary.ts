import { dayKey } from '../../utils/time'
import { windows, type FishingWindow, type HourCheck, type HourStatus, type TideTurn } from './fishingRules'

/** Days treated as reasonably sure, then days marked as less certain. */
export const SURE_DAYS = 3
export const LATER_DAYS = 4

/** One local day of the sea forecast, boiled down to the answer and a few ranges. */
export interface DaySummary {
  key: string
  /** First hour of the day in the forecast (the current hour for today). */
  first: Date
  status: HourStatus
  /** The longest stretch within the limits that starts this day, if any. */
  best: FishingWindow | null
  /** Ranges over the best window, else over daylight, else over the whole day; null when no values. */
  wind: [number, number] | null
  gustMax: number | null
  /** Waves the limits were checked against: open sea within range, else the coast. */
  waves: [number, number] | null
  firstHigh: TideTurn | null
  /** When the forecast stops in this day's daylight: the rest of the day is not known. */
  endsAt: Date | null
}

function range(values: (number | null)[]): [number, number] | null {
  const v = values.filter((x): x is number => x !== null)
  return v.length ? [Math.min(...v), Math.max(...v)] : null
}

function checkedWave(c: HourCheck): number | null {
  return typeof c.open === 'object' ? c.open.waveHeight : c.hour.waveHeight
}

/** Light in the last hour means the day carries on past the forecast. */
const moreLight = (last: HourCheck) => last.daylight === true

/** Up to `count` days with daylight in the forecast, in order, from the hour checks. */
export function daySummaries(checks: HourCheck[], tides: TideTurn[], timeZone: string, count = 3): DaySummary[] {
  const byDay = new Map<string, HourCheck[]>()
  for (const c of checks) {
    const key = dayKey(c.hour.time, timeZone)
    const list = byDay.get(key)
    if (list) list.push(c)
    else byDay.set(key, [c])
  }
  const all = windows(checks)
  // A day the forecast only reaches in the dark (the last night) has nothing to answer.
  const last = checks.at(-1)
  const usable = [...byDay.entries()].filter(([, day]) => day.some((c) => c.daylight !== false))
  return usable.slice(0, count).map(([key, day]) => {
    const spans = all.filter((w) => dayKey(w.start, timeZone) === key)
    const best = spans.reduce<FishingWindow | null>((a, b) => (a && a.hours >= b.hours ? a : b), null)
    const inBest = best
      ? day.filter((c) => c.hour.time >= best.start && c.hour.time < best.end)
      : []
    const light = day.filter((c) => !c.reasons.some((r) => r.kind === 'dark'))
    const basis = inBest.length ? inBest : light.length ? light : day
    const status: HourStatus = day.some((c) => c.status === 'warning')
      ? 'warning'
      : best
        ? 'within'
        : // Night hours are outside when only daylight counts; judge by the hours that could be within.
          (light.length ? light : day).every((c) => c.status === 'unknown')
          ? 'unknown'
          : 'outside'
    const gusts = range(basis.map((c) => c.hour.gusts))
    return {
      key,
      first: day[0].hour.time,
      status,
      best,
      wind: range(basis.map((c) => c.hour.wind)),
      gustMax: gusts ? gusts[1] : null,
      waves: range(basis.map(checkedWave)),
      firstHigh: tides.find((t) => t.kind === 'high' && dayKey(t.time, timeZone) === key) ?? null,
      endsAt: last && day.includes(last) && moreLight(last) ? new Date(last.hour.time.getTime() + 3_600_000) : null,
    }
  })
}
