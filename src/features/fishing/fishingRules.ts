import type { MarineHour, OffshoreSample } from '../../types/marine'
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
  /** How far out the boat goes, km: waves are checked out to here. */
  rangeKm: RangeKm
}

export const RANGES_KM = [10, 20, 40] as const
export type RangeKm = (typeof RANGES_KM)[number]

/** Starting points for a small offshore boat, to be changed by the user. */
export const DEFAULT_LIMITS: FishingLimits = { wind: 25, gusts: 35, waveHeight: 1.5, minPeriod: 6, daylightOnly: true, rangeKm: 20 }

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
      rangeKm: (RANGES_KM as readonly unknown[]).includes(r.rangeKm) ? (r.rangeKm as RangeKm) : DEFAULT_LIMITS.rangeKm,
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

// ------------------------------------------------------------ open sea

/** The roughest open-sea point within range for one hour. */
export interface OpenSea {
  waveHeight: number
  wavePeriod: number | null
  waveDirection: number | null
  ringKm: number
  bearing: number
}

/**
 * Highest waves within `rangeKm` at hour `i`. 'none' when no sea point lies
 * within range (a sheltered inlet, say), 'missing' when there are sea points
 * but none has a value this hour.
 */
export function openSea(offshore: OffshoreSample[], i: number, rangeKm: number): OpenSea | 'none' | 'missing' {
  const near = offshore.filter((o) => o.ringKm <= rangeKm)
  if (near.length === 0) return 'none'
  let best: OpenSea | null = null
  for (const o of near) {
    const h = o.waveHeight[i]
    if (h === null || h === undefined) continue
    if (!best || h > best.waveHeight) {
      best = { waveHeight: h, wavePeriod: o.wavePeriod[i] ?? null, waveDirection: o.waveDirection[i] ?? null, ringKm: o.ringKm, bearing: o.bearing }
    }
  }
  return best ?? 'missing'
}

// ---------------------------------------------------------- evaluation

export type Reason =
  | { kind: 'warning'; event: string }
  | { kind: 'wind' | 'gusts'; value: number; limit: number }
  | { kind: 'waves' | 'period'; value: number; limit: number; where: 'coast' | 'offshore' }
  | { kind: 'dark' }

export type HourStatus = 'within' | 'outside' | 'warning' | 'unknown'

export const STATUS_TEXT: Record<HourStatus, string> = {
  within: 'Within your limits',
  outside: 'Outside your limits',
  warning: 'SAWS marine warning',
  unknown: 'Cannot check: data missing',
}

export interface HourCheck {
  hour: MarineHour
  status: HourStatus
  /** Why the hour is outside the limits (or under a warning). */
  reasons: Reason[]
  /** What could not be checked because the model sent no value. */
  missing: ('wind' | 'gusts' | 'waves' | 'period' | 'offshore' | 'daylight')[]
  daylight: boolean | null
  /** Roughest open sea within range, or why there is none. */
  open: OpenSea | 'none' | 'missing'
}

export function checkHour(
  hour: MarineHour,
  limits: FishingLimits,
  days: DailyPoint[],
  warnings: OfficialAlert[],
  open: OpenSea | 'none' | 'missing' = 'none',
): HourCheck {
  const reasons: Reason[] = []
  const missing: HourCheck['missing'] = []
  const daylight = isDaylight(hour.time, days)

  const active = warnings.filter((w) => isMarineWarning(w) && inForce(w, hour.time))
  for (const w of active) reasons.push({ kind: 'warning', event: w.event })

  const over = (kind: 'wind' | 'gusts', value: number | null, limit: number) => {
    if (value === null) missing.push(kind)
    else if (value > limit) reasons.push({ kind, value, limit })
  }
  over('wind', hour.wind, limits.wind)
  over('gusts', hour.gusts, limits.gusts)

  // Waves: at the coastal cell and the roughest open sea within range; either can break a limit.
  if (hour.waveHeight === null) missing.push('waves')
  if (open === 'missing') missing.push('offshore')
  const seas: { where: 'coast' | 'offshore'; height: number | null; period: number | null }[] = [
    { where: 'coast', height: hour.waveHeight, period: hour.wavePeriod },
    ...(typeof open === 'object' ? [{ where: 'offshore' as const, height: open.waveHeight, period: open.wavePeriod }] : []),
  ]
  const worst = seas.filter((x) => x.height !== null && x.height > limits.waveHeight).sort((a, b) => b.height! - a.height!)[0]
  if (worst) reasons.push({ kind: 'waves', value: worst.height!, limit: limits.waveHeight, where: worst.where })
  if (limits.minPeriod > 0) {
    if (hour.wavePeriod === null) missing.push('period')
    const short = seas.filter((x) => x.period !== null && x.period < limits.minPeriod).sort((a, b) => a.period! - b.period!)[0]
    if (short) reasons.push({ kind: 'period', value: short.period!, limit: limits.minPeriod, where: short.where })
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
  return { hour, status, reasons, missing, daylight, open }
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
