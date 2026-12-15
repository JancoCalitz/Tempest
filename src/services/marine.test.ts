import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  MARINE_HOURS,
  OFFSHORE_RINGS,
  GFS_WAVE_MODEL,
  GFS_WIND_MODEL,
  clearMarineCache,
  clearSecondOpinionCache,
  distanceKm,
  fetchMarine,
  fetchSecondOpinion,
  gfsWaveUrl,
  gfsWindUrl,
  parseSecondOpinion,
  marineUrl,
  offsetPoint,
  offshoreRing,
  offshoreUrl,
  parseMarine,
  parseOffshore,
  seaWindUrl,
} from './marine'

const T0 = Date.UTC(2026, 11, 14, 9) / 1000
const times = (n: number, from = 0) => Array.from({ length: n }, (_, h) => T0 + (h + from) * 3600)

function marineBody(n = 3, wave: (number | null)[] = Array(n).fill(1.2)) {
  return {
    latitude: -34.2083,
    longitude: 18.4583,
    hourly: {
      time: times(n),
      wave_height: wave,
      wave_direction: Array(n).fill(204),
      wave_period: Array(n).fill(9),
      swell_wave_height: Array(n).fill(1),
      swell_wave_direction: Array(n).fill(242),
      swell_wave_period: Array(n).fill(8),
      wind_wave_height: Array(n).fill(0.2),
      sea_surface_temperature: Array(n).fill(14.5),
      sea_level_height_msl: [0.05, -0.11, -0.32].slice(0, n),
      ocean_current_velocity: Array(n).fill(0.4),
      ocean_current_direction: Array(n).fill(90),
    },
  }
}

function windBody(n = 3, from = 0) {
  return {
    latitude: -34.21,
    longitude: 18.45,
    hourly: {
      time: times(n, from),
      wind_speed_10m: Array(n).fill(18),
      wind_gusts_10m: Array(n).fill(30),
      wind_direction_10m: Array(n).fill(135),
      visibility: Array(n).fill(24000),
      weather_code: Array(n).fill(1),
    },
  }
}

const fetchMock = vi.fn<typeof fetch>()
const respond = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

beforeEach(() => {
  clearMarineCache()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('marine requests', () => {
  it('ask for the nearest sea cell, 72 hours', () => {
    for (const u of [marineUrl(-34.19, 18.43), seaWindUrl(-34.19, 18.43)]) {
      const url = new URL(u)
      expect(url.searchParams.get('cell_selection')).toBe('sea')
      expect(url.searchParams.get('forecast_hours')).toBe(String(MARINE_HOURS))
    }
    expect(new URL(marineUrl(0, 0)).host).toBe('marine-api.open-meteo.com')
    expect(new URL(marineUrl(0, 0)).searchParams.get('hourly')).toContain('swell_wave_period')
    expect(new URL(seaWindUrl(0, 0)).searchParams.get('hourly')).toContain('wind_gusts_10m')
  })
})

describe('parseMarine', () => {
  it('joins waves and wind by time and reports the sea point', () => {
    const f = parseMarine(marineBody(), windBody(), { lat: -34.19, lon: 18.43 }, new Date(0))
    expect(f.hours).toHaveLength(3)
    expect(f.hours[0]).toMatchObject({ waveHeight: 1.2, wavePeriod: 9, swellPeriod: 8, wind: 18, gusts: 30, seaLevel: 0.05 })
    expect(f.seaPoint).toEqual({ lat: -34.2083, lon: 18.4583 })
    expect(f.distanceKm).toBeGreaterThan(1)
    expect(f.distanceKm).toBeLessThan(5)
  })

  it('leaves wind empty for hours the wind response lacks', () => {
    const f = parseMarine(marineBody(), windBody(2, 1), { lat: -34.19, lon: 18.43 }, new Date(0))
    expect(f.hours[0].wind).toBeNull()
    expect(f.hours[1].wind).toBe(18)
  })

  it('has no sea point inland, where every wave value is empty', () => {
    const f = parseMarine(marineBody(3, [null, null, null]), windBody(), { lat: -25.7, lon: 28.2 }, new Date(0))
    expect(f.seaPoint).toBeNull()
    expect(f.distanceKm).toBeNull()
  })

  it('rejects a response without times', () => {
    expect(() => parseMarine({ hourly: {} }, windBody(), { lat: 0, lon: 0 }, new Date(0))).toThrow(/hourly time/)
  })
})

/** One ring response: land (empty) to the north, open sea elsewhere. */
function ringBody(at = { lat: -34.19, lon: 18.43 }) {
  return offshoreRing(at).map((r) => ({
    latitude: r.lat,
    longitude: r.lon,
    hourly: {
      time: times(3),
      wave_height: r.bearing === 0 ? [null, null, null] : [r.ringKm / 10, r.ringKm / 10, null],
      wave_period: [8, 8, 8],
      wave_direction: [200, 200, 200],
    },
  }))
}

describe('offshore ring', () => {
  it('samples eight bearings on each ring, on land as well as sea', () => {
    const ring = offshoreRing({ lat: -34.4, lon: 20.84 })
    expect(ring).toHaveLength(OFFSHORE_RINGS.length * 8)
    expect(distanceKm({ lat: -34.4, lon: 20.84 }, ring[2])).toBeCloseTo(10, 0)
    expect(new URL(offshoreUrl({ lat: -34.4, lon: 20.84 })).searchParams.get('cell_selection')).toBe('nearest')
    expect(offsetPoint({ lat: 0, lon: 179.95 }, 20, 90).lon).toBeLessThan(-179)
  })

  it('drops land points and aligns values by time', () => {
    const t = times(3).map((x) => new Date(x * 1000))
    const samples = parseOffshore(ringBody(), { lat: -34.19, lon: 18.43 }, t)
    expect(samples).toHaveLength(OFFSHORE_RINGS.length * 7)
    expect(samples.find((s) => s.ringKm === 40)?.waveHeight).toEqual([4, 4, null])
  })

  it('rejects a response with the wrong number of points', () => {
    expect(() => parseOffshore([], { lat: 0, lon: 0 }, [])).toThrow(/offshore points/)
  })
})

describe('fetchMarine', () => {
  it('loads the three responses once, then serves the cache', async () => {
    fetchMock.mockImplementation(async (url) => {
      const u = String(url)
      return respond(u.includes('cell_selection=nearest') ? ringBody() : u.includes('marine-api') ? marineBody() : windBody())
    })
    const a = await fetchMarine(-34.19, 18.43)
    await fetchMarine(-34.19, 18.43)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(a.hours[2].wind).toBe(18)
    expect(a.offshore.length).toBeGreaterThan(0)
  })
})

describe('second opinion (GFS and GFS-Wave)', () => {
  const gfsWind = (n = 3) => ({
    latitude: -34.25,
    longitude: 18.5,
    hourly: { time: times(n), wind_speed_10m: Array(n).fill(20), wind_gusts_10m: Array(n).fill(30), wind_direction_10m: Array(n).fill(90) },
  })
  const gfsWave = (n = 3, h: (number | null)[] = Array(n).fill(1.7), from = 0) => ({
    latitude: -34.5,
    longitude: 18.5,
    hourly: { time: times(n, from), wave_height: h, wave_period: Array(n).fill(7), wave_direction: Array(n).fill(130) },
  })

  it('asks for the GFS and GFS-Wave models at the nearest sea cell', () => {
    const wind = new URL(gfsWindUrl(-34.4, 20.85))
    expect(wind.origin + wind.pathname).toBe('https://api.open-meteo.com/v1/forecast')
    expect(wind.searchParams.get('models')).toBe(GFS_WIND_MODEL)
    expect(wind.searchParams.get('cell_selection')).toBe('sea')
    expect(wind.searchParams.get('forecast_hours')).toBe(String(MARINE_HOURS))
    const wave = new URL(gfsWaveUrl(-34.4, 20.85))
    expect(wave.origin + wave.pathname).toBe('https://marine-api.open-meteo.com/v1/marine')
    expect(wave.searchParams.get('models')).toBe(GFS_WAVE_MODEL)
    expect(wave.searchParams.get('hourly')).toBe('wave_height,wave_period,wave_direction')
  })

  it('joins wind and waves by time, leaving gaps empty, not zero', () => {
    const o = parseSecondOpinion(gfsWind(3), gfsWave(3, [1.7, null, 1.9], 1), new Date())
    expect(o.hours.map((h) => h.time.getTime() / 1000)).toEqual(times(4))
    expect(o.hours[0]).toMatchObject({ wind: 20, waveHeight: null })
    expect(o.hours[1]).toMatchObject({ wind: 20, gusts: 30, waveHeight: 1.7, wavePeriod: 7, waveDirection: 130 })
    expect(o.hours[2].waveHeight).toBeNull()
    expect(o.hours[3]).toMatchObject({ wind: null, waveHeight: 1.9 })
    expect(o.wavePoint).toEqual({ lat: -34.5, lon: 18.5 })
  })

  it('has no wave point when the wave model has no sea here', () => {
    expect(parseSecondOpinion(gfsWind(), gfsWave(3, [null, null, null]), new Date()).wavePoint).toBeNull()
  })

  it('loads both responses once, then serves the cache', async () => {
    clearSecondOpinionCache()
    fetchMock.mockImplementation(async (url) => respond(String(url).includes('marine-api') ? gfsWave() : gfsWind()))
    const a = await fetchSecondOpinion(-34.4, 20.85)
    await fetchSecondOpinion(-34.4, 20.85)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(a.hours[0]).toMatchObject({ wind: 20, waveHeight: 1.7 })
  })
})

describe('distanceKm', () => {
  it('measures great-circle distance', () => {
    expect(distanceKm({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(111.2, 0)
  })
})
