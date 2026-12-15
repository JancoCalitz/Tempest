import { describe, expect, it } from 'vitest'
import { SYNTHETIC_START, syntheticForecast } from '../../test/fixtures'
import type { MarineHour } from '../../types/marine'
import type { OfficialAlert } from '../../types/warnings'
import { DEFAULT_LIMITS, checkHour, type TideTurn } from './fishingRules'
import { daySummaries } from './daySummary'

const H = 3_600_000
const { daily } = syntheticForecast() // UTC, daylight 06:00–18:00

function hour(i: number, o: Partial<MarineHour> = {}): MarineHour {
  return {
    time: new Date(SYNTHETIC_START + i * H),
    waveHeight: 1,
    waveDirection: 200,
    wavePeriod: 9,
    swellHeight: 0.8,
    swellDirection: 225,
    swellPeriod: 10,
    windWaveHeight: 0.2,
    seaTemperature: 15,
    seaLevel: 0,
    currentSpeed: 0.5,
    currentDirection: 90,
    wind: 15,
    gusts: 25,
    windDirection: 135,
    visibility: 20000,
    weatherCode: 1,
    ...o,
  }
}

const check = (h: MarineHour, alerts: OfficialAlert[] = []) => checkHour(h, DEFAULT_LIMITS, daily, alerts)

describe('daySummaries', () => {
  it('gives each day its longest window and the ranges inside it', () => {
    // Day 1 from 05:00: calm 06–09, windy 10–11, calm 12–17 with a bigger sea.
    const hours = Array.from({ length: 43 }, (_, k) => {
      const i = 5 + k
      if (i === 10 || i === 11) return hour(i, { wind: 40, gusts: 55 })
      if (i >= 12 && i < 18) return hour(i, { wind: 10 + (i - 12), gusts: 20, waveHeight: 1 + (i - 12) / 20 })
      return hour(i)
    })
    const tides: TideTurn[] = [
      { kind: 'low', time: new Date(SYNTHETIC_START + 8 * H), level: -0.5 },
      { kind: 'high', time: new Date(SYNTHETIC_START + 14 * H), level: 0.6 },
    ]
    const [today, tomorrow] = daySummaries(hours.map((h) => check(h)), tides, 'UTC')
    expect(today.status).toBe('within')
    expect(today.best).toMatchObject({ start: new Date(SYNTHETIC_START + 12 * H), hours: 6 })
    expect(today.wind).toEqual([10, 15])
    expect(today.gustMax).toBe(20)
    expect(today.waves?.[0]).toBeCloseTo(1)
    expect(today.waves?.[1]).toBeCloseTo(1.25)
    expect(today.firstHigh?.time).toEqual(new Date(SYNTHETIC_START + 14 * H))
    expect(today.first).toEqual(new Date(SYNTHETIC_START + 5 * H))
    expect(tomorrow.best?.hours).toBe(12)
    expect(tomorrow.firstHigh).toBeNull()
  })

  it('uses daylight hours for a day with no window, and says so', () => {
    const hours = Array.from({ length: 24 }, (_, i) => hour(i, i >= 6 && i < 18 ? { wind: 30 + i } : { wind: 5 }))
    const [day] = daySummaries(hours.map((h) => check(h)), [], 'UTC')
    expect(day.status).toBe('outside')
    expect(day.best).toBeNull()
    expect(day.wind).toEqual([36, 47])
  })

  it('puts a SAWS marine warning ahead of everything else', () => {
    const alert = {
      id: 'w',
      event: 'Damaging Waves',
      onset: null,
      until: new Date(SYNTHETIC_START + 30 * H),
      expires: null,
    } as unknown as OfficialAlert
    const hours = Array.from({ length: 24 }, (_, i) => hour(i))
    const [day] = daySummaries(hours.map((h) => check(h, [alert])), [], 'UTC')
    expect(day.status).toBe('warning')
  })

  it('reports a day of missing values as unknown with no ranges, never as calm', () => {
    const hours = Array.from({ length: 24 }, (_, i) => hour(i, { wind: null, gusts: null, waveHeight: null }))
    const [day] = daySummaries(hours.map((h) => check(h)), [], 'UTC')
    expect(day.status).toBe('unknown')
    expect(day.wind).toBeNull()
    expect(day.waves).toBeNull()
  })

  it('leaves out a day the forecast only reaches before sunrise', () => {
    const hours = Array.from({ length: 28 }, (_, i) => hour(i)) // to 03:00 on day 2
    const days = daySummaries(hours.map((h) => check(h)), [], 'UTC')
    expect(days).toHaveLength(1)
  })

  it('says when the forecast stops in the middle of a day, so a short window is not read as the sea turning', () => {
    const hours = Array.from({ length: 32 }, (_, i) => hour(i)) // to 08:00 on day 2, two hours after sunrise
    const [first, second] = daySummaries(hours.map((h) => check(h)), [], 'UTC')
    expect(first.endsAt).toBeNull()
    expect(second.best?.hours).toBe(2)
    expect(second.endsAt).toEqual(new Date(SYNTHETIC_START + 32 * H))
  })

  it('stops at the requested number of days', () => {
    const hours = Array.from({ length: 96 }, (_, i) => hour(i))
    expect(daySummaries(hours.map((h) => check(h)), [], 'UTC', 3)).toHaveLength(3)
  })
})
