import SunCalc from 'suncalc'

/**
 * Solunar times: the traditional angler's guide (John Alden Knight, 1926)
 * that fish feed most while the moon is overhead or underfoot (major periods)
 * and as it rises or sets (minor periods), with stronger days near new and
 * full moon. It is a guide, not a forecast; Tempest labels it that way.
 *
 * Everything is calculated locally from the moon's position, so it needs no
 * network request.
 */

export type SolunarEvent = 'overhead' | 'underfoot' | 'moonrise' | 'moonset'

export interface SolunarPeriod {
  kind: 'major' | 'minor'
  event: SolunarEvent
  /** The moment of the event; the period is centred on it. */
  peak: Date
  start: Date
  end: Date
}

export type SolunarRating = 1 | 2 | 3 | 4

export interface SolunarDay {
  /** Local midnight at the start of the day. */
  date: Date
  /** 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter. */
  phase: number
  /** Fraction of the moon's disc lit, 0–1. */
  illumination: number
  phaseName: string
  moonrise: Date | null
  moonset: Date | null
  /** Sorted by the time of their event. */
  periods: SolunarPeriod[]
  rating: SolunarRating
  /** Plain-language reasons for the rating, strongest first. */
  reasons: string[]
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const STEP = 10 * MINUTE
const MAJOR_HALF = HOUR
const MINOR_HALF = 30 * MINUTE
/** suncalc's rise/set altitude: parallax and refraction for the moon's centre. */
const HORIZON = (0.133 * Math.PI) / 180
const SYNODIC_DAYS = 29.530588853

export const RATING_TEXT: Record<SolunarRating, string> = {
  1: 'Average',
  2: 'Good',
  3: 'Very good',
  4: 'Best',
}

/**
 * The phase name, giving the four exact phases (new, first quarter, full,
 * last quarter) only within about a day of the moment, as almanacs do.
 */
export function phaseName(phase: number): string {
  const p = ((phase % 1) + 1) % 1
  const day = 1 / SYNODIC_DAYS
  const exact: [number, string][] = [
    [0, 'New moon'],
    [0.25, 'First quarter'],
    [0.5, 'Full moon'],
    [0.75, 'Last quarter'],
    [1, 'New moon'],
  ]
  for (const [at, name] of exact) if (Math.abs(p - at) <= day) return name
  if (p < 0.25) return 'Waxing crescent'
  if (p < 0.5) return 'Waxing gibbous'
  if (p < 0.75) return 'Waning gibbous'
  return 'Waning crescent'
}

/** Days from the nearest new or full moon, and which one it is. */
export function nearestSyzygy(phase: number): { kind: 'new' | 'full'; days: number } {
  const p = ((phase % 1) + 1) % 1
  const toNew = Math.min(p, 1 - p) * SYNODIC_DAYS
  const toFull = Math.abs(p - 0.5) * SYNODIC_DAYS
  return toNew <= toFull ? { kind: 'new', days: toNew } : { kind: 'full', days: toFull }
}

function altitude(t: number, lat: number, lon: number): number {
  return SunCalc.getMoonPosition(new Date(t), lat, lon).altitude
}

/** Moon events between start (inclusive) and end (exclusive). */
export function moonEvents(start: Date, end: Date, lat: number, lon: number): { event: SolunarEvent; time: Date }[] {
  const from = start.getTime()
  const to = end.getTime()
  const times: number[] = []
  for (let t = from - STEP; t <= to + STEP; t += STEP) times.push(t)
  const alt = times.map((t) => altitude(t, lat, lon))
  const found: { event: SolunarEvent; time: Date }[] = []
  const keep = (event: SolunarEvent, t: number) => {
    if (t >= from && t < to) found.push({ event, time: new Date(Math.round(t / MINUTE) * MINUTE) })
  }

  for (let i = 1; i < times.length; i++) {
    const a = alt[i - 1] - HORIZON
    const b = alt[i] - HORIZON
    if (a < 0 && b >= 0) keep('moonrise', times[i - 1] + (STEP * -a) / (b - a))
    if (a >= 0 && b < 0) keep('moonset', times[i - 1] + (STEP * a) / (a - b))
  }
  for (let i = 1; i < times.length - 1; i++) {
    const [l, m, r] = [alt[i - 1], alt[i], alt[i + 1]]
    const isMax = m > l && m >= r
    const isMin = m < l && m <= r
    if (!isMax && !isMin) continue
    // Vertex of the parabola through the three samples.
    const denom = l - 2 * m + r
    const shift = denom === 0 ? 0 : (STEP * (l - r)) / (2 * denom)
    keep(isMax ? 'overhead' : 'underfoot', times[i] + shift)
  }
  return found.sort((x, y) => x.time.getTime() - y.time.getTime())
}

function overlaps(a: { start: Date; end: Date }, b: { start: Date; end: Date }): boolean {
  return a.start.getTime() < b.end.getTime() && b.start.getTime() < a.end.getTime()
}

/**
 * One local day of solunar times. `end` is the next local midnight; sunrise
 * and sunset (from the weather forecast) raise the rating when a major period
 * falls across them, as most solunar tables do.
 */
export function solunarDay(
  date: Date,
  end: Date,
  lat: number,
  lon: number,
  sunrise: Date | null,
  sunset: Date | null,
): SolunarDay {
  const middle = new Date((date.getTime() + end.getTime()) / 2)
  const { phase, fraction } = SunCalc.getMoonIllumination(middle)
  const events = moonEvents(date, end, lat, lon)
  const periods: SolunarPeriod[] = events.map(({ event, time }) => {
    const half = event === 'overhead' || event === 'underfoot' ? MAJOR_HALF : MINOR_HALF
    return {
      kind: half === MAJOR_HALF ? 'major' : 'minor',
      event,
      peak: time,
      start: new Date(time.getTime() - half),
      end: new Date(time.getTime() + half),
    }
  })

  let points = 0
  const reasons: string[] = []
  const syzygy = nearestSyzygy(phase)
  const which = syzygy.kind === 'new' ? 'new moon' : 'full moon'
  if (syzygy.days <= 1) {
    points += 2
    reasons.push(syzygy.days < 0.5 ? capitalise(which) : `Within a day of ${which}`)
  } else if (syzygy.days <= 3) {
    points += 1
    reasons.push(`${Math.round(syzygy.days)} days from ${which}`)
  }
  const sunEvents = [
    { name: 'sunrise', at: sunrise },
    { name: 'sunset', at: sunset },
  ].filter((s): s is { name: string; at: Date } => s.at !== null)
  const majors = periods.filter((p) => p.kind === 'major')
  const twilight = sunEvents.find((s) =>
    majors.some((p) => overlaps(p, { start: new Date(s.at.getTime() - HOUR), end: new Date(s.at.getTime() + HOUR) })),
  )
  if (twilight) {
    points += 1
    reasons.push(`Major period near ${twilight.name}`)
  }

  return {
    date,
    phase,
    illumination: fraction,
    phaseName: phaseName(phase),
    moonrise: events.find((e) => e.event === 'moonrise')?.time ?? null,
    moonset: events.find((e) => e.event === 'moonset')?.time ?? null,
    periods: periods.sort((a, b) => a.peak.getTime() - b.peak.getTime()),
    rating: Math.min(4, 1 + points) as SolunarRating,
    reasons,
  }
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Solunar days for the forecast's days (each from local midnight to the next). */
export function solunarDays(
  days: { date: Date; sunrise: Date | null; sunset: Date | null }[],
  lat: number,
  lon: number,
  count = 7,
): SolunarDay[] {
  return days.slice(0, count).map((d, i) => {
    const end = days[i + 1]?.date ?? new Date(d.date.getTime() + 24 * HOUR)
    return solunarDay(d.date, end, lat, lon, d.sunrise, d.sunset)
  })
}
