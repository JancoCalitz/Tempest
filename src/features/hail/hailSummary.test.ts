import { describe, expect, it } from 'vitest'
import type { HailForecast } from '../../types/weather'
import { hailLevel, summariseHail } from './hailSummary'

const H = 3_600_000
const START = Date.UTC(2026, 11, 14, 0)
const est = (ship: number) => ({ ship, cape: 0, mixingRatio: 11, lapseRate: 6, temp500: -10, shear: 10, freezingLevel: 4000 })

function forecast(ships: (number | null)[]): HailForecast {
  return {
    times: ships.map((_, i) => new Date(START + i * H)),
    estimates: ships.map((s) => (s === null ? null : est(s))),
    source: { provider: 'Open-Meteo', url: 'https://open-meteo.com/', retrievedAt: new Date(START) },
  }
}

describe('hailLevel', () => {
  it('uses SPC’s reading points', () => {
    expect(hailLevel(0.99)).toBe('low')
    expect(hailLevel(1)).toBe('favourable')
    expect(hailLevel(4)).toBe('very-high')
  })
})

describe('summariseHail', () => {
  it('finds the peak and the highest hour per local day, from the current hour on', () => {
    const ships = Array.from({ length: 48 }, (_, i) => (i === 2 ? 9 : i === 30 ? 2.5 : 0.1))
    const s = summariseHail(forecast(ships), new Date(START + 10.5 * H), 'UTC')
    // Hour 2 is past; the current hour (10) counts.
    expect(s.hours).toBe(38)
    expect(s.peak?.estimate.ship).toBe(2.5)
    expect(s.days.map((d) => d.peak?.estimate.ship)).toEqual([0.1, 2.5])
  })

  it('counts missing hours instead of reading them as zero', () => {
    const s = summariseHail(forecast([null, null, 0.4]), new Date(START), 'UTC')
    expect(s.missing).toBe(2)
    expect(s.days[0].missing).toBe(2)
    expect(s.peak?.estimate.ship).toBe(0.4)
  })

  it('has no peak when every hour is missing', () => {
    const s = summariseHail(forecast([null, null]), new Date(START), 'UTC')
    expect(s.peak).toBeNull()
    expect(s.days[0].peak).toBeNull()
  })

  it('splits days in the place’s time zone', () => {
    const s = summariseHail(forecast(Array.from({ length: 24 }, () => 0.2)), new Date(START), 'Africa/Johannesburg')
    expect(s.days).toHaveLength(2)
    expect(s.days[0].hours).toBe(22)
  })
})
