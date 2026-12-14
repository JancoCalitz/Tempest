import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  GRID_SIZE,
  HAIL_HOURS,
  clearOpenMeteoCache,
  fetchHail,
  fetchHailGrid,
  gridCells,
  gridCentre,
  hailGridUrl,
  hailUrl,
  parseHail,
  parseHailGrid,
} from './openMeteo'
import { HAIL_HOURLY_VARIABLES } from '../utils/hail'

const T0 = Date.UTC(2026, 11, 14, 9) / 1000

/** The sea-level case from utils/hail.test.ts (SHIP 1.088), as Open-Meteo sends it. */
const BASE: Record<string, number | null> = {
  cape: 2000,
  freezing_level_height: 4000,
  surface_pressure: 1000,
  dew_point_2m: 25,
  wind_speed_10m: 0,
  wind_direction_10m: 0,
  dew_point_850hPa: 10,
  dew_point_700hPa: 0,
  temperature_700hPa: 2,
  temperature_500hPa: -12,
  geopotential_height_700hPa: 3000,
  geopotential_height_500hPa: 5000,
  geopotential_height_400hPa: 7000,
  geopotential_height_300hPa: 9000,
  wind_speed_700hPa: 15,
  wind_direction_700hPa: 270,
  wind_speed_500hPa: 20,
  wind_direction_500hPa: 270,
  wind_speed_400hPa: 20,
  wind_direction_400hPa: 270,
  wind_speed_300hPa: 30,
  wind_direction_300hPa: 270,
}

function point(hours = 3, override: (h: number) => Record<string, number | null> = () => ({})) {
  const hourly: Record<string, unknown[]> = { time: Array.from({ length: hours }, (_, h) => T0 + h * 3600) }
  for (const v of HAIL_HOURLY_VARIABLES) {
    hourly[v] = Array.from({ length: hours }, (_, h) => (v in override(h) ? override(h)[v] : BASE[v]))
  }
  return { latitude: -26, longitude: 28, elevation: 0, hourly }
}

const fetchMock = vi.fn<typeof fetch>()
const respond = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

beforeEach(() => {
  clearOpenMeteoCache()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('hail requests', () => {
  it('asks for every ingredient, winds in m/s, 72 hours', () => {
    const url = new URL(hailUrl(-25.75, 28.19))
    expect(url.searchParams.get('hourly')?.split(',')).toEqual(HAIL_HOURLY_VARIABLES)
    expect(url.searchParams.get('wind_speed_unit')).toBe('ms')
    expect(url.searchParams.get('forecast_hours')).toBe(String(HAIL_HOURS))
  })

  it('keeps the grid request to the same cells as the other layers', () => {
    const cells = gridCells(gridCentre(-26, 28))
    const url = new URL(hailGridUrl(cells))
    expect(url.searchParams.get('latitude')?.split(',')).toHaveLength(GRID_SIZE * GRID_SIZE)
    expect(url.searchParams.get('wind_speed_unit')).toBe('ms')
    // 22 variables: about 2.2 Open-Meteo calls per point.
    expect(HAIL_HOURLY_VARIABLES).toHaveLength(22)
  })
})

describe('parseHail', () => {
  it('computes SHIP for each hour', () => {
    const f = parseHail(point(), new Date(0))
    expect(f.times).toHaveLength(3)
    expect(f.estimates[0]?.ship).toBeCloseTo(1.088, 3)
    expect(f.source.provider).toBe('Open-Meteo')
  })

  it('leaves an hour with a missing ingredient as no value, not zero', () => {
    const f = parseHail(point(3, (h): Record<string, number | null> => (h === 1 ? { cape: null } : {})), new Date(0))
    expect(f.estimates[1]).toBeNull()
    expect(f.estimates[2]).not.toBeNull()
  })

  it('needs the ground height to place 6 km', () => {
    const body = { ...point(), elevation: undefined }
    expect(parseHail(body, new Date(0)).estimates.every((e) => e === null)).toBe(true)
  })

  it('rejects a body without times', () => {
    expect(() => parseHail({ hourly: {} }, new Date(0))).toThrow(/hourly time/)
  })
})

describe('fetchHail', () => {
  it('caches a place for ten minutes', async () => {
    fetchMock.mockImplementation(async () => respond(point()))
    await fetchHail(-26, 28)
    await fetchHail(-26, 28)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('hail grid', () => {
  const centre = gridCentre(-26, 28)
  const cells = gridCells(centre)

  it('holds the index only, with missing points left empty', () => {
    const body = cells.map((_, i) => (i === 5 ? { latitude: 0, longitude: 0 } : point()))
    const field = parseHailGrid(body, centre, cells, new Date(0))
    expect(Object.keys(field.values)).toEqual(['hail'])
    expect(field.values.hail![0][0]).toBeCloseTo(1.088, 3)
    expect(field.values.hail![0][5]).toBeNull()
  })

  it('is cached apart from the basic grid', async () => {
    fetchMock.mockImplementation(async () => respond(cells.map(() => point())))
    const a = await fetchHailGrid(-26, 28)
    await fetchHailGrid(-26.4, 28.4)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(a.values.hail).toBeDefined()
    expect(String(fetchMock.mock.calls[0][0])).toContain('geopotential_height_500hPa')
  })
})
