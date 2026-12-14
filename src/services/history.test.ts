import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  LEAD_DAYS,
  clearHistoryCache,
  era5Cell,
  era5DailyUrl,
  fetchDailyHistory,
  parseDailyHistory,
  parseVerification,
  previousRunsUrl,
  verificationWindow,
} from './history'

const T0 = Date.UTC(2026, 10, 1) / 1000

describe('ERA5 daily history', () => {
  it('asks for the nearest ERA5 cell, so one cell always gives the same request', () => {
    expect(era5Cell(-33.92, 18.42)).toEqual({ lat: -34, lon: 18.5 })
    const url = new URL(era5DailyUrl(-33.92, 18.42, '1991-01-01', '2020-12-31'))
    expect(url.searchParams.get('latitude')).toBe('-34.00')
    expect(url.searchParams.get('models')).toBe('era5')
    expect(url.searchParams.get('cell_selection')).toBe('nearest')
    expect(url.searchParams.get('daily')).toBe('temperature_2m_mean,precipitation_sum')
  })

  it('keeps days ERA5 has not reached as null, never zero', () => {
    const h = parseDailyHistory(
      {
        latitude: -34,
        longitude: 18.5,
        elevation: 24,
        timezone: 'Africa/Johannesburg',
        daily: { time: ['2026-12-07', '2026-12-08', '2026-12-09'], temperature_2m_mean: [20, 21, null], precipitation_sum: [0, 1.2, null] },
      },
      'u',
      new Date(),
    )
    expect(h.dates).toEqual(['2026-12-07', '2026-12-08', '2026-12-09'])
    expect(h.precipitation).toEqual([0, 1.2, null])
    expect(h.grid).toEqual({ lat: -34, lon: 18.5, elevation: 24 })
  })

  it('rejects malformed dates', () => {
    expect(() => parseDailyHistory({ timezone: 'UTC', latitude: 0, longitude: 0, daily: { time: ['12/07/2026'] } }, 'u', new Date())).toThrow(
      /bad date/,
    )
  })

  describe('fetching', () => {
    const fetchMock = vi.fn<typeof fetch>()
    beforeEach(() => {
      clearHistoryCache()
      fetchMock.mockReset()
      vi.stubGlobal('fetch', fetchMock)
    })
    afterEach(() => vi.unstubAllGlobals())

    it('caches identical requests', async () => {
      fetchMock.mockImplementation(
        async () =>
          new Response(JSON.stringify({ latitude: 0, longitude: 0, timezone: 'UTC', daily: { time: ['2026-01-01'] } })),
      )
      await fetchDailyHistory(1, 1, '2026-01-01', '2026-01-01')
      await fetchDailyHistory(1.01, 0.99, '2026-01-01', '2026-01-01')
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })
  })
})

describe('verification data', () => {
  it('covers the 40 days to yesterday', () => {
    expect(verificationWindow(new Date('2026-12-14T10:00:00Z'))).toEqual({ start: '2026-11-04', end: '2026-12-13' })
  })

  it('requests every lead day from the previous-runs archive', () => {
    const url = new URL(previousRunsUrl(-33.92, 18.42, '2026-11-04', '2026-12-13'))
    expect(url.searchParams.get('hourly')?.split(',')).toHaveLength(LEAD_DAYS)
    expect(url.searchParams.get('hourly')).toMatch(/^temperature_2m_previous_day1,.*previous_day7$/)
  })

  it('joins forecasts to reanalysis by valid time', () => {
    const forecast = {
      latitude: -33.99,
      longitude: 18.43,
      elevation: 40,
      timezone: 'Africa/Johannesburg',
      hourly: { time: [T0, T0 + 3600, T0 + 7200], temperature_2m_previous_day1: [20, 21, 22], temperature_2m_previous_day7: [18, null, 25] },
    }
    // ERA5 is behind: the last hour is missing, and it starts an hour early.
    const reference = { latitude: -34, longitude: 18.5, elevation: 24, hourly: { time: [T0 - 3600, T0, T0 + 3600], temperature_2m: [19, 19.5, 20.5] } }
    const v = parseVerification(forecast, reference, { forecasts: 'f', reference: 'r' }, new Date())
    expect(v.times).toHaveLength(3)
    expect(v.reference).toEqual([19.5, 20.5, null])
    expect(v.forecasts[0]).toEqual([20, 21, 22])
    expect(v.forecasts[1]).toEqual([null, null, null])
    expect(v.forecasts[6]).toEqual([18, null, 25])
    expect(v.referenceGrid.elevation).toBe(24)
  })
})
