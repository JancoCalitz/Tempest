import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  MODELS,
  clearOpenMeteoCache,
  fetchModelForecast,
  fetchModelRun,
  isRunStale,
  modelForecastUrl,
  modelRunUrl,
  parseModelForecast,
  parseModelRun,
} from './openMeteo'

const T0 = Date.UTC(2026, 11, 14, 0) / 1000

function body() {
  return {
    latitude: -33.9,
    longitude: 18.4,
    timezone: 'Africa/Johannesburg',
    timezone_abbreviation: 'SAST',
    hourly: {
      time: [T0, T0 + 3600, T0 + 7200],
      temperature_2m_ecmwf_ifs025: [20, 21, 22],
      precipitation_ecmwf_ifs025: [0, 0.4, 0],
      wind_speed_10m_ecmwf_ifs025: [10, 12, 14],
      // ARPEGE ends early: the provider sends nulls past its range.
      temperature_2m_meteofrance_arpege_world: [19, null, null],
      precipitation_meteofrance_arpege_world: [0, null, null],
      wind_speed_10m_meteofrance_arpege_world: [9, null, null],
    },
  }
}

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  clearOpenMeteoCache()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('model forecasts', () => {
  it('asks for every catalogued model on one hourly axis', () => {
    const url = new URL(modelForecastUrl(-33.92, 18.42))
    expect(url.searchParams.get('models')).toBe(
      'ecmwf_ifs025,gfs_global,icon_global,ukmo_global_deterministic_10km,meteofrance_arpege_world,jma_gsm',
    )
    expect(url.searchParams.get('hourly')).toBe('temperature_2m,precipitation,wind_speed_10m')
    expect(url.searchParams.get('forecast_days')).toBe('7')
    expect(MODELS.map((m) => m.id)).toEqual(['ecmwf', 'gfs', 'icon', 'ukmo', 'arpege', 'jma'])
  })

  it('reads model-suffixed columns and keeps missing hours null, never zero', () => {
    const f = parseModelForecast(body(), new Date())
    expect(f.times).toHaveLength(3)
    expect(f.series.ecmwf.temperature).toEqual([20, 21, 22])
    expect(f.series.arpege.temperature).toEqual([19, null, null])
    expect(f.series.arpege.precipitation).toEqual([0, null, null])
    // Models absent from the response are all null.
    expect(f.series.gfs.windSpeed).toEqual([null, null, null])
    expect(f.timezoneAbbreviation).toBe('SAST')
  })

  it('rejects a response without times', () => {
    expect(() => parseModelForecast({ timezone: 'UTC', hourly: {} }, new Date())).toThrow(/hourly times/)
  })

  it('caches by place', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(body())))
    await fetchModelForecast(-33.92, 18.42)
    await fetchModelForecast(-33.921, 18.419)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('model runs', () => {
  it('uses the documented metadata domain for each model', () => {
    expect(modelRunUrl('icon')).toBe('https://api.open-meteo.com/data/dwd_icon_global_native/static/meta.json')
    expect(modelRunUrl('gfs')).toBe('https://api.open-meteo.com/data/ncep_gfs025/static/meta.json')
  })

  it('converts unix seconds and intervals, treating 0 as unknown', () => {
    const run = parseModelRun('ecmwf', {
      last_run_initialisation_time: T0,
      last_run_availability_time: T0 + 7.8 * 3600,
      update_interval_seconds: 21600,
      temporal_resolution_seconds: 10800,
      data_end_time: 0,
    })
    expect(run.initialised?.toISOString()).toBe('2026-12-14T00:00:00.000Z')
    expect(run.updateHours).toBe(6)
    expect(run.stepHours).toBe(3)
    expect(run.dataEnd).toBeNull()
  })

  it('fetches and caches each model run', async () => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ last_run_initialisation_time: T0 })))
    await fetchModelRun('jma')
    await fetchModelRun('jma')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('flags a run that has stopped updating', () => {
    const run = parseModelRun('gfs', { last_run_initialisation_time: T0, update_interval_seconds: 21600 })
    expect(isRunStale(run, new Date((T0 + 20 * 3600) * 1000))).toBe(false)
    expect(isRunStale(run, new Date((T0 + 40 * 3600) * 1000))).toBe(true)
  })
})
