import SunCalc from 'suncalc'
import { describe, expect, it } from 'vitest'
import { moonEvents, nearestSyzygy, phaseName, solunarDay, solunarDays } from './solunar'

const WITSAND = { lat: -34.4, lon: 20.85 }
const HOUR = 3_600_000
const utcDay = (iso: string) => new Date(`${iso}T00:00:00Z`)

/** The first UTC midnight from `from` whose noon phase is within about half a day of `target`. */
function dayNearPhase(from: Date, target: number): Date {
  for (let d = 0; d < 40; d++) {
    const day = new Date(from.getTime() + d * 24 * HOUR)
    const { phase } = SunCalc.getMoonIllumination(new Date(day.getTime() + 12 * HOUR))
    const off = Math.min(Math.abs(phase - target), 1 - Math.abs(phase - target)) * 29.53
    if (off <= 0.6) return day
  }
  throw new Error('no such day')
}

describe('phaseName', () => {
  it('gives the exact phases only within about a day of the moment', () => {
    const day = 1 / 29.53
    expect(phaseName(0)).toBe('New moon')
    expect(phaseName(1 - 0.5 * day)).toBe('New moon')
    expect(phaseName(0.13)).toBe('Waxing crescent')
    expect(phaseName(0.25 - 0.5 * day)).toBe('First quarter')
    expect(phaseName(0.25 + 2 * day)).toBe('Waxing gibbous')
    expect(phaseName(0.25 - 2 * day)).toBe('Waxing crescent')
    expect(phaseName(0.5)).toBe('Full moon')
    expect(phaseName(0.62)).toBe('Waning gibbous')
    expect(phaseName(0.75)).toBe('Last quarter')
    expect(phaseName(0.9)).toBe('Waning crescent')
  })
})

describe('nearestSyzygy', () => {
  it('measures days to the nearer of new and full moon', () => {
    expect(nearestSyzygy(0.5)).toEqual({ kind: 'full', days: 0 })
    expect(nearestSyzygy(0.98).kind).toBe('new')
    expect(nearestSyzygy(0.98).days).toBeCloseTo(0.59, 1)
    expect(nearestSyzygy(0.25).days).toBeCloseTo(7.38, 1)
  })
})

describe('moonEvents', () => {
  it('finds moonrise and moonset within a few minutes of suncalc', () => {
    for (const iso of ['2026-12-14', '2026-12-20', '2027-01-03', '2027-03-15']) {
      const start = utcDay(iso)
      const events = moonEvents(start, new Date(start.getTime() + 24 * HOUR), WITSAND.lat, WITSAND.lon)
      const ref = SunCalc.getMoonTimes(start, WITSAND.lat, WITSAND.lon, true)
      for (const [event, at] of [
        ['moonrise', ref.rise],
        ['moonset', ref.set],
      ] as const) {
        const ours = events.find((e) => e.event === event)
        if (!at) expect(ours).toBeUndefined()
        else expect(Math.abs(ours!.time.getTime() - at.getTime())).toBeLessThan(3 * 60_000)
      }
    }
  })

  it('puts overhead at the highest point and underfoot at the lowest', () => {
    const start = utcDay('2026-12-14')
    const events = moonEvents(start, new Date(start.getTime() + 24 * HOUR), WITSAND.lat, WITSAND.lon)
    const alt = (t: number) => SunCalc.getMoonPosition(new Date(t), WITSAND.lat, WITSAND.lon).altitude
    const over = events.find((e) => e.event === 'overhead')!.time.getTime()
    const under = events.find((e) => e.event === 'underfoot')!.time.getTime()
    expect(alt(over)).toBeGreaterThanOrEqual(alt(over - 20 * 60_000))
    expect(alt(over)).toBeGreaterThanOrEqual(alt(over + 20 * 60_000))
    expect(alt(under)).toBeLessThanOrEqual(alt(under - 20 * 60_000))
    expect(alt(under)).toBeLessThanOrEqual(alt(under + 20 * 60_000))
  })

  it('keeps only events inside the day', () => {
    const start = utcDay('2026-12-14')
    const end = new Date(start.getTime() + 24 * HOUR)
    for (const e of moonEvents(start, end, WITSAND.lat, WITSAND.lon)) {
      expect(e.time.getTime()).toBeGreaterThanOrEqual(start.getTime())
      expect(e.time.getTime()).toBeLessThan(end.getTime())
    }
  })
})

describe('solunarDay', () => {
  it('centres two-hour major and one-hour minor periods on the moon events', () => {
    const start = utcDay('2026-12-14')
    const day = solunarDay(start, new Date(start.getTime() + 24 * HOUR), WITSAND.lat, WITSAND.lon, null, null)
    expect(day.periods.length).toBeGreaterThan(0)
    for (const p of day.periods) {
      const length = p.end.getTime() - p.start.getTime()
      expect(length).toBe(p.kind === 'major' ? 2 * HOUR : HOUR)
      expect(p.peak.getTime() - p.start.getTime()).toBe(length / 2)
      expect(p.kind === 'major').toBe(p.event === 'overhead' || p.event === 'underfoot')
    }
    const peaks = day.periods.map((p) => p.peak.getTime())
    expect(peaks).toEqual([...peaks].sort((a, b) => a - b))
  })

  it('rates days at full moon above days at the quarters', () => {
    const full = dayNearPhase(utcDay('2026-12-01'), 0.5)
    const quarter = dayNearPhase(utcDay('2026-12-01'), 0.25)
    const at = (d: Date) => solunarDay(d, new Date(d.getTime() + 24 * HOUR), WITSAND.lat, WITSAND.lon, null, null)
    const f = at(full)
    expect(f.phaseName).toBe('Full moon')
    expect(f.rating).toBeGreaterThanOrEqual(3)
    expect(f.reasons[0]).toMatch(/full moon/i)
    const q = at(quarter)
    expect(q.rating).toBe(1)
    expect(q.reasons).toEqual([])
  })

  it('adds a point when a major period falls across sunrise or sunset', () => {
    const quarter = dayNearPhase(utcDay('2026-12-01'), 0.25)
    const end = new Date(quarter.getTime() + 24 * HOUR)
    const plain = solunarDay(quarter, end, WITSAND.lat, WITSAND.lon, null, null)
    const major = plain.periods.find((p) => p.kind === 'major')!
    const withSun = solunarDay(quarter, end, WITSAND.lat, WITSAND.lon, major.peak, null)
    expect(withSun.rating).toBe(plain.rating + 1)
    expect(withSun.reasons).toContain('Major period near sunrise')
  })
})

describe('solunarDays', () => {
  it('runs each day to the next day’s midnight and stops at the count', () => {
    const days = Array.from({ length: 10 }, (_, i) => ({
      date: new Date(utcDay('2026-12-14').getTime() + i * 24 * HOUR),
      sunrise: null,
      sunset: null,
    }))
    const out = solunarDays(days, WITSAND.lat, WITSAND.lon, 7)
    expect(out).toHaveLength(7)
    expect(out.map((d) => d.date)).toEqual(days.slice(0, 7).map((d) => d.date))
    expect(solunarDays(days.slice(0, 2), WITSAND.lat, WITSAND.lon, 7)).toHaveLength(2)
  })
})
