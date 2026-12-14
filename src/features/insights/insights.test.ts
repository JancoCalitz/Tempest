import { describe, expect, it } from 'vitest'
import type { DailyHistory, VerificationData } from '../../types/history'
import {
  monthlyNormals,
  monthlyStats,
  precipitationPercent,
  recentMonths,
  seasons,
  temperatureAnomaly,
  type MonthStat,
} from './climate'
import { loadNormals, NORMALS_STORAGE_KEY, saveNormals } from './normalsStorage'
import { verify } from './verification'

/** Daily history from start to end (inclusive); temp = month number, precip 1 mm a day. */
function history(start: string, end: string, patch: (date: string) => { t?: number | null; p?: number | null } = () => ({})): DailyHistory {
  const dates: string[] = []
  for (let d = new Date(`${start}T00:00:00Z`); d <= new Date(`${end}T00:00:00Z`); d = new Date(d.getTime() + 86_400_000)) {
    dates.push(d.toISOString().slice(0, 10))
  }
  return {
    grid: { lat: 0, lon: 0, elevation: 0 },
    timezone: 'UTC',
    dates,
    temperatureMean: dates.map((d) => (patch(d).t === undefined ? Number(d.slice(5, 7)) : (patch(d).t as number | null))),
    precipitation: dates.map((d) => (patch(d).p === undefined ? 1 : (patch(d).p as number | null))),
    source: { provider: 'Open-Meteo', url: '', retrievedAt: new Date() },
    url: 'u',
  }
}

describe('monthly statistics', () => {
  it('averages temperature and sums precipitation over complete months only', () => {
    const stats = monthlyStats(history('2026-01-01', '2026-03-10'))
    expect(stats.map((s) => [s.key, s.temperature, s.precipitation])).toEqual([
      ['2026-01', 1, 31],
      ['2026-02', 2, 28],
      // ERA5 has only reached 10 March: no partial month is reported.
      ['2026-03', null, null],
    ])
    expect(recentMonths(stats, 12).map((s) => s.key)).toEqual(['2026-01', '2026-02'])
  })

  it('treats a single missing day as an incomplete month, never as zero', () => {
    const [jan] = monthlyStats(history('2026-01-01', '2026-01-31', (d) => (d === '2026-01-15' ? { p: null } : {})))
    expect(jan.temperature).toBe(1)
    expect(jan.precipitation).toBeNull()
  })

  it('builds normals from complete years and counts them', () => {
    const stats = monthlyStats(history('1991-01-01', '1993-12-31', (d) => (d === '1992-07-04' ? { t: null } : {})))
    const normals = monthlyNormals(stats)
    expect(normals[0]).toMatchObject({ month: 1, temperature: 1, precipitation: 31, temperatureYears: 3 })
    expect(normals[6].temperatureYears).toBe(2)
    expect(normals[6].precipitationYears).toBe(3)
    // February: two 28-day years and the leap year 1992.
    expect(normals[1].precipitation).toBeCloseTo((28 + 29 + 28) / 3)
  })
})

describe('seasons', () => {
  it('returns complete Dec–Feb style seasons named by their months', () => {
    const stats = monthlyStats(history('2025-01-01', '2026-03-31'))
    const list = seasons(stats, null, 4)
    expect(list.map((s) => s.label)).toEqual([
      'Mar 2025 – May 2025',
      'Jun 2025 – Aug 2025',
      'Sep 2025 – Nov 2025',
      'Dec 2025 – Feb 2026',
    ])
    const djf = list[3]
    expect(djf.temperature).toBeCloseTo((12 + 1 + 2) / 3)
    expect(djf.precipitation).toBe(31 + 31 + 28)
    expect(djf.normalTemperature).toBeNull()
  })

  it('adds normals for the same months when they are loaded', () => {
    const normals = monthlyNormals(monthlyStats(history('1991-01-01', '1991-12-31', () => ({ t: 10, p: 2 }))))
    const [s] = seasons(monthlyStats(history('2026-06-01', '2026-08-31')), normals, 1)
    expect(s.normalTemperature).toBe(10)
    expect(s.normalPrecipitation).toBe(2 * (30 + 31 + 31))
  })
})

describe('signed values', () => {
  it('never shows a negative zero', async () => {
    const { signed } = await import('./insightCharts')
    expect(signed(-0.04)).toBe('0.0')
    expect(signed(-0.05)).toBe('−0.1')
    expect(signed(1.25, 2)).toBe('+1.25')
  })
})

describe('anomalies', () => {
  it('reports temperature as a difference and precipitation as percent of normal', () => {
    expect(temperatureAnomaly(12.5, 11)).toBe(1.5)
    expect(temperatureAnomaly(null, 11)).toBeNull()
    expect(precipitationPercent(30, 60)).toBe(50)
    // A near-zero normal (a desert dry season) gives no percentage at all.
    expect(precipitationPercent(3, 0.05)).toBeNull()
  })
})

describe('normals storage', () => {
  const normals = monthlyNormals([] as MonthStat[])
  const entry = { grid: { lat: -34, lon: 18.5, elevation: 24 }, normals, url: 'u', savedAt: '2026-12-14T10:00:00Z' }

  it('round-trips by ERA5 cell and ignores malformed data', () => {
    saveNormals({ lat: -34, lon: 18.5 }, entry, localStorage)
    expect(loadNormals({ lat: -34, lon: 18.5 }, localStorage)).toEqual(entry)
    expect(loadNormals({ lat: -34.25, lon: 18.5 }, localStorage)).toBeNull()

    localStorage.setItem(NORMALS_STORAGE_KEY, JSON.stringify({ '-34.00,18.50': { ...entry, normals: [1, 2] } }))
    expect(loadNormals({ lat: -34, lon: 18.5 }, localStorage)).toBeNull()
    localStorage.setItem(NORMALS_STORAGE_KEY, 'not json')
    expect(loadNormals({ lat: -34, lon: 18.5 }, localStorage)).toBeNull()
  })
})

describe('verification', () => {
  it('scores each lead day on paired hours only, with sample sizes', () => {
    const times = [0, 1, 2, 25].map((h) => new Date(Date.UTC(2026, 10, 1, h)))
    const data: VerificationData = {
      forecastGrid: { lat: 0, lon: 0, elevation: 0 },
      referenceGrid: { lat: 0, lon: 0, elevation: 0 },
      timezone: 'UTC',
      times,
      forecasts: [
        [11, 9, 12, 10],
        [null, null, null, null],
      ],
      reference: [10, 10, null, 10],
      urls: { forecasts: 'f', reference: 'r' },
      source: { provider: 'Open-Meteo', url: '', retrievedAt: new Date() },
    }
    const { scores, from, to } = verify(data)
    expect(scores[0]).toEqual({ lead: 1, pairs: 3, days: 2, mae: 2 / 3, bias: 0 })
    expect(scores[1]).toEqual({ lead: 2, pairs: 0, days: 0, mae: null, bias: null })
    expect(from).toEqual(times[0])
    expect(to).toEqual(times[3])
  })
})
