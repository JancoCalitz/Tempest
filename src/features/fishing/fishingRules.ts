import type { MarineHour } from '../../types/marine'
import type { OfficialAlert } from '../../types/warnings'
import type { DailyPoint } from '../../types/weather'
import { browserStorage } from '../../utils/storage'

/**
 * The skipper's own limits. Tempest only compares the forecast with them; it
 * does not decide what is safe for a boat, crew or launch.
 */
export interface FishingLimits {
  /** Highest mean wind, km/h. */
  wind: number
  /** Highest gust, km/h. */
  gusts: number
  /** Highest significant wave height, m. */
  waveHeight: number
  /** Shortest mean wave period, s: short, steep waves are rougher. 0 switches it off. */
  minPeriod: number
  /** Count only hours between sunrise and sunset. */
  daylightOnly: boolean
}

/** Starting points for a small offshore boat, to be changed by the user. */
export const DEFAULT_LIMITS: FishingLimits = { wind: 25, gusts: 35, waveHeight: 1.5, minPeriod: 6, daylightOnly: true }

/** Accepted ranges, in canonical units. */
export const LIMIT_RANGES = {
  wind: { min: 5, max: 100 },
  gusts: { min: 5, max: 150 },
  waveHeight: { min: 0.3, max: 8 },
  minPeriod: { min: 0, max: 20 },
} as const

export const LIMITS_STORAGE_KEY = 'tempest.fishing.limits.v1'

function inRange(v: unknown, r: { min: number; max: number }): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= r.min && v <= r.max
}

/** Stored limits; anything missing or out of range falls back to the default for that limit. */
export function loadLimits(storage: Pick<Storage, 'getItem'> | undefined = browserStorage()): FishingLimits {
  try {
    const raw: unknown = JSON.parse(storage?.getItem(LIMITS_STORAGE_KEY) ?? 'null')
    if (typeof raw !== 'object' || raw === null) return DEFAULT_LIMITS
    const r = raw as Record<string, unknown>
    const pick = (k: keyof typeof LIMIT_RANGES) => (inRange(r[k], LIMIT_RANGES[k]) ? r[k] : DEFAULT_LIMITS[k])
    return {
      wind: pick('wind'),
      gusts: pick('gusts'),
      waveHeight: pick('waveHeight'),
      minPeriod: pick('minPeriod'),
      daylightOnly: typeof r.daylightOnly === 'boolean' ? r.daylightOnly : DEFAULT_LIMITS.daylightOnly,
    }
  } catch {
    return DEFAULT_LIMITS
  }
}

export function saveLimits(limits: FishingLimits, storage: Pick<Storage, 'setItem'> | undefined = browserStorage()) {
  try {
    storage?.setItem(LIMITS_STORAGE_KEY, JSON.stringify(limits))
  } catch {
    // Storage blocked: the limits last for this visit only.
  }
}

// ------------------------------------------------------------ warnings

/** SAWS marine events that put every hour they cover outside the limits. */
export function isMarineWarning(alert: OfficialAlert): boolean {
  return /wave|wind|surge|gale|swell/i.test(alert.event)
}

/** Whether an alert is in force during the hour starting at `time`. */
export function inForce(alert: OfficialAlert, time: Date): boolean {
  const start = time.getTime()
  const end = start + 3_600_000
  const onset = alert.onset?.getTime() ?? -Infinity
  const until = alert.until?.getTime() ?? Infinity
  return onset < end && until > start
}

// ------------------------------------------------------------- daylight

/** True between sunrise and sunset, false outside, null when the day's times are unknown. */
export function isDaylight(time: Date, days: DailyPoint[]): boolean | null {
  const t = time.getTime() + 1_800_000 // the middle of the hour
  // The local day the hour falls in: the last one starting at or before it.
  const day = days.filter((d) => d.date.getTime() <= t).at(-1)
  if (!day || t - day.date.getTime() >= 25 * 3_600_000 || !day.sunrise || !day.sunset) return null
  return t >= day.sunrise.getTime() && t < day.sunset.getTime()
}

// ---------------------------------------------------------- evaluation

export type Reason =
  | { kind: 'warning'; event: string }
  | { kind: 'wind' | 'gusts' | 'waves'; value: number; limit: number }
  | { kind: 'period'; value: number; limit: number }
  | { kind: 'dark' }

export type HourStatus = 'within' | 'outside' | 'warning' | 'unknown'

export interface HourCheck {
  hour: MarineHour
  status: HourStatus
  /** Why the hour is outside the limits (or under a warning). */
  reasons: Reason[]
  /** What could not be checked because the model sent no value. */
  missing: ('wind' | 'gusts' | 'waves' | 'period' | 'daylight')[]
  daylight: boolean | null
}

export function checkHour(hour: MarineHour, limits: FishingLimits, days: DailyPoint[], warnings: OfficialAlert[]): HourCheck {
  const reasons: Reason[] = []
  const missing: HourCheck['missing'] = []
  const daylight = isDaylight(hour.time, days)

  const active = warnings.filter((w) => isMarineWarning(w) && inForce(w, hour.time))
  for (const w of active) reasons.push({ kind: 'warning', event: w.event })

  const over = (kind: 'wind' | 'gusts' | 'waves', value: number | null, limit: number) => {
    if (value === null) missing.push(kind)
    else if (value > limit) reasons.push({ kind, value, limit })
  }
  over('wind', hour.wind, limits.wind)
  over('gusts', hour.gusts, limits.gusts)
  over('waves', hour.waveHeight, limits.waveHeight)
  if (limits.minPeriod > 0) {
    if (hour.wavePeriod === null) missing.push('period')
    else if (hour.wavePeriod < limits.minPeriod) reasons.push({ kind: 'period', value: hour.wavePeriod, limit: limits.minPeriod })
  }
  if (limits.daylightOnly) {
    if (daylight === null) missing.push('daylight')
    else if (!daylight) reasons.push({ kind: 'dark' })
  }

  // A known breach is definite even with other values missing; a clean hour
  // with gaps is unknown, never "within".
  const status: HourStatus = active.length
    ? 'warning'
    : reasons.length
      ? 'outside'
      : missing.length
        ? 'unknown'
        : 'within'
  return { hour, status, reasons, missing, daylight }
}

export interface FishingWindow {
  start: Date
  /** End of the last hour in the window. */
  end: Date
  hours: number
}

/** Runs of consecutive hours within the limits, at least `minHours` long. */
export function windows(checks: HourCheck[], minHours = 2): FishingWindow[] {
  const out: FishingWindow[] = []
  let run: HourCheck[] = []
  const flush = () => {
    if (run.length >= minHours) {
      out.push({ start: run[0].hour.time, end: new Date(run.at(-1)!.hour.time.getTime() + 3_600_000), hours: run.length })
    }
    run = []
  }
  for (const c of checks) {
    const contiguous = run.length === 0 || c.hour.time.getTime() - run.at(-1)!.hour.time.getTime() === 3_600_000
    if (c.status === 'within' && contiguous) run.push(c)
    else {
      flush()
      if (c.status === 'within') run.push(c)
    }
  }
  flush()
  return out
}

// ---------------------------------------------------------------- tides

export interface TideTurn {
  kind: 'high' | 'low'
  /** Hour nearest the turn; hourly values put it within about half an hour. */
  time: Date
  level: number
}

/** High and low water from the model's hourly sea level (tide plus surge). */
export function tideTurns(hours: MarineHour[]): TideTurn[] {
  const turns: TideTurn[] = []
  for (let i = 1; i < hours.length - 1; i++) {
    const [a, b, c] = [hours[i - 1].seaLevel, hours[i].seaLevel, hours[i + 1].seaLevel]
    if (a === null || b === null || c === null) continue
    // >= on one side only, so a flat top of two equal hours counts once.
    if (b > a && b >= c) turns.push({ kind: 'high', time: hours[i].time, level: b })
    else if (b < a && b <= c) turns.push({ kind: 'low', time: hours[i].time, level: b })
  }
  return turns
}
