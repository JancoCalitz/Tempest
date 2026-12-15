import { describe, expect, it } from 'vitest'
import type { MarineHour } from '../../types/marine'
import type { OfficialAlert } from '../../types/warnings'
import type { DailyPoint } from '../../types/weather'
import {
  DEFAULT_LIMITS,
  LIMITS_STORAGE_KEY,
  checkHour,
  inForce,
  isMarineWarning,
  loadLimits,
  openSea,
  saveLimits,
  tideTurns,
  windows,
} from './fishingRules'
import { isDaylight } from '../../utils/sun'

const H = 3_600_000
const T0 = Date.UTC(2026, 11, 14, 0) // midnight UTC

function hour(i: number, o: Partial<MarineHour> = {}): MarineHour {
  return {
    time: new Date(T0 + i * H),
    waveHeight: 1,
    waveDirection: 200,
    wavePeriod: 9,
    swellHeight: 0.8,
    swellDirection: 220,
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

/** Two UTC days with sunrise 05:00 and sunset 19:00. */
const DAYS: DailyPoint[] = [0, 1].map((d) => ({
  date: new Date(T0 + d * 24 * H),
  weatherCode: null,
  temperatureMax: null,
  temperatureMin: null,
  precipitationSum: null,
  precipitationProbabilityMax: null,
  windSpeedMax: null,
  windGustsMax: null,
  sunrise: new Date(T0 + (d * 24 + 5) * H),
  sunset: new Date(T0 + (d * 24 + 19) * H),
  uvIndexMax: null,
})) as DailyPoint[]

function alert(event: string, onsetH: number | null, untilH: number | null): OfficialAlert {
  return {
    id: event,
    source: 'saws',
    event,
    headline: null,
    terms: [],
    issued: null,
    onset: onsetH === null ? null : new Date(T0 + onsetH * H),
    until: untilH === null ? null : new Date(T0 + untilH * H),
    untilLabel: 'Expires',
    area: 'M_Table Bay / Table Bay',
    description: null,
    instruction: null,
    link: 'https://www.weathersa.co.za/',
  }
}

describe('limits storage', () => {
  it('falls back per limit for missing or out-of-range values', () => {
    const store = { getItem: () => JSON.stringify({ wind: 30, gusts: 9999, waveHeight: 'x', daylightOnly: false }) }
    expect(loadLimits(store)).toEqual({ ...DEFAULT_LIMITS, wind: 30, daylightOnly: false })
    expect(loadLimits({ getItem: () => JSON.stringify({ rangeKm: 40 }) }).rangeKm).toBe(40)
    expect(loadLimits({ getItem: () => JSON.stringify({ rangeKm: 33 }) }).rangeKm).toBe(20)
    expect(loadLimits({ getItem: () => '{bad' })).toEqual(DEFAULT_LIMITS)
    expect(loadLimits(undefined)).toEqual(DEFAULT_LIMITS)
  })

  it('round-trips', () => {
    const map = new Map<string, string>()
    const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) }
    saveLimits({ ...DEFAULT_LIMITS, waveHeight: 2.5 }, store)
    expect(map.has(LIMITS_STORAGE_KEY)).toBe(true)
    expect(loadLimits(store).waveHeight).toBe(2.5)
  })
})

describe('isDaylight', () => {
  it('uses the day’s sunrise and sunset', () => {
    expect(isDaylight(new Date(T0 + 4 * H), DAYS)).toBe(false)
    expect(isDaylight(new Date(T0 + 5 * H), DAYS)).toBe(true)
    expect(isDaylight(new Date(T0 + 19 * H), DAYS)).toBe(false)
    expect(isDaylight(new Date(T0 + 30 * H), DAYS)).toBe(true)
    expect(isDaylight(new Date(T0 + 60 * H), DAYS)).toBeNull()
  })
})

describe('checkHour', () => {
  it('passes an hour inside every limit', () => {
    expect(checkHour(hour(10), DEFAULT_LIMITS, DAYS, []).status).toBe('within')
  })

  it('names each limit that is broken', () => {
    const c = checkHour(hour(10, { wind: 30, waveHeight: 2, wavePeriod: 5 }), DEFAULT_LIMITS, DAYS, [])
    expect(c.status).toBe('outside')
    expect(c.reasons.map((r) => r.kind)).toEqual(['wind', 'waves', 'period'])
    expect(c.reasons[1]).toMatchObject({ where: 'coast' })
  })

  it('counts darkness only when daylight-only is on', () => {
    expect(checkHour(hour(2), DEFAULT_LIMITS, DAYS, []).reasons).toEqual([{ kind: 'dark' }])
    expect(checkHour(hour(2), { ...DEFAULT_LIMITS, daylightOnly: false }, DAYS, []).status).toBe('within')
  })

  it('never passes an hour with missing values, but a known breach still counts', () => {
    const gap = checkHour(hour(10, { gusts: null }), DEFAULT_LIMITS, DAYS, [])
    expect(gap.status).toBe('unknown')
    expect(gap.missing).toEqual(['gusts'])
    expect(checkHour(hour(10, { gusts: null, wind: 40 }), DEFAULT_LIMITS, DAYS, []).status).toBe('outside')
  })

  it('lets a SAWS marine warning override everything while it is in force', () => {
    const w = alert('Damaging Waves', 8, 12)
    expect(checkHour(hour(10), DEFAULT_LIMITS, DAYS, [w]).status).toBe('warning')
    expect(checkHour(hour(13), DEFAULT_LIMITS, DAYS, [w]).status).toBe('within')
    // A non-marine warning is shown elsewhere but does not set the hour.
    expect(checkHour(hour(10), DEFAULT_LIMITS, DAYS, [alert('Disruptive Rain', 8, 12)]).status).toBe('within')
  })

  it('can switch the period limit off', () => {
    expect(checkHour(hour(10, { wavePeriod: null }), { ...DEFAULT_LIMITS, minPeriod: 0 }, DAYS, []).status).toBe('within')
  })
})

describe('open sea', () => {
  const sample = (ringKm: number, heights: (number | null)[]) => ({
    ringKm,
    bearing: 90,
    point: { lat: 0, lon: 0 },
    waveHeight: heights,
    wavePeriod: heights.map(() => 5),
    waveDirection: heights.map(() => 100),
  })

  it('takes the roughest point within range', () => {
    const rings = [sample(10, [1.0]), sample(20, [1.6]), sample(40, [2.5])]
    expect(openSea(rings, 0, 20)).toMatchObject({ waveHeight: 1.6, ringKm: 20 })
    expect(openSea(rings, 0, 40)).toMatchObject({ waveHeight: 2.5 })
    expect(openSea([sample(40, [2])], 0, 20)).toBe('none')
    expect(openSea([sample(10, [null])], 0, 20)).toBe('missing')
  })

  it('breaks the wave and period limits offshore even when the coast is calm', () => {
    const c = checkHour(hour(10), DEFAULT_LIMITS, DAYS, [], openSea([sample(20, Array(24).fill(1.9))], 10, 20))
    expect(c.status).toBe('outside')
    expect(c.reasons).toEqual([
      { kind: 'waves', value: 1.9, limit: 1.5, where: 'offshore' },
      { kind: 'period', value: 5, limit: 6, where: 'offshore' },
    ])
  })

  it('cannot pass an hour whose open-sea values are missing', () => {
    const c = checkHour(hour(10), DEFAULT_LIMITS, DAYS, [], 'missing')
    expect(c.status).toBe('unknown')
    expect(c.missing).toEqual(['offshore'])
  })
})

describe('warnings', () => {
  it('recognises SAWS marine events', () => {
    expect(isMarineWarning(alert('Damaging Waves', null, null))).toBe(true)
    expect(isMarineWarning(alert('Damaging Winds', null, null))).toBe(true)
    expect(isMarineWarning(alert('Storm Surges', null, null))).toBe(true)
    expect(isMarineWarning(alert('Severe Thunderstorms', null, null))).toBe(false)
  })

  it('treats an hour that overlaps the warning as in force', () => {
    const w = alert('Damaging Waves', 8.5, 12)
    expect(inForce(w, new Date(T0 + 8 * H))).toBe(true)
    expect(inForce(w, new Date(T0 + 12 * H))).toBe(false)
    expect(inForce(alert('x', null, null), new Date(T0))).toBe(true)
  })
})

describe('windows', () => {
  it('lists runs of hours within the limits, at least two long', () => {
    const checks = Array.from({ length: 24 }, (_, i) =>
      checkHour(hour(i, i === 9 ? { wind: 40 } : {}), DEFAULT_LIMITS, DAYS, []),
    )
    const w = windows(checks)
    expect(w.map((x) => [x.start.getUTCHours(), x.hours])).toEqual([
      [5, 4],
      [10, 9],
    ])
    expect(w[1].end.getUTCHours()).toBe(19)
  })
})

describe('tideTurns', () => {
  it('finds highs and lows in the hourly sea level', () => {
    const levels = [0, 0.4, 0.6, 0.5, 0.1, -0.3, -0.5, -0.4, 0]
    const turns = tideTurns(levels.map((l, i) => hour(i, { seaLevel: l })))
    expect(turns.map((t) => [t.kind, t.time.getUTCHours(), t.level])).toEqual([
      ['high', 2, 0.6],
      ['low', 6, -0.5],
    ])
  })

  it('skips turns next to missing values', () => {
    expect(tideTurns([0, 1, null, 0].map((l, i) => hour(i, { seaLevel: l })))).toEqual([])
  })
})
