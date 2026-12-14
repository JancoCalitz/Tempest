import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  GRID_SIZE,
  WeatherServiceError,
  clearOpenMeteoCache,
  fetchGrid,
  gridCells,
  gridCentre,
  gridUrl,
  parseGrid,
} from './openMeteo'

const T0 = Date.UTC(2026, 11, 14, 9) / 1000

function point(i: number, hours = 3) {
  return {
    latitude: 0,
    longitude: 0,
    hourly: {
      time: Array.from({ length: hours }, (_, h) => T0 + h * 3600),
      temperature_2m: Array.from({ length: hours }, (_, h) => i + h),
      precipitation: Array.from({ length: hours }, () => 0),
      cloud_cover: Array.from({ length: hours }, () => 50),
    },
  }
}

function gridBody(n = GRID_SIZE * GRID_SIZE) {
  return Array.from({ length: n }, (_, i) => point(i))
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

describe('gridCentre', () => {
  it('snaps to the 3° lattice so nearby selections share a grid', () => {
    expect(gridCentre(-33.9, 18.4)).toEqual({ lat: -33, lon: 18 })
    expect(gridCentre(-32.6, 19.4)).toEqual({ lat: -33, lon: 18 })
  })

  it('keeps the whole grid off the poles', () => {
    expect(gridCentre(89, 0).lat).toBe(84)
    expect(gridCentre(-90, 0).lat).toBe(-84)
  })

  it('wraps longitude', () => {
    expect(gridCentre(0, 179.9).lon).toBe(-180)
  })
})

describe('gridCells', () => {
  const cells = gridCells({ lat: 0, lon: 180 })

  it('builds a square grid, north-west first', () => {
    expect(cells).toHaveLength(GRID_SIZE * GRID_SIZE)
    expect(cells[0].lat).toBe(5)
    expect(cells[0].lon).toBe(175)
    expect(cells.at(-1)!.lat).toBe(-5)
  })

  it('wraps cells across the antimeridian', () => {
    const centre = cells[60]
    expect(centre.lon).toBe(-180)
    expect(centre.west).toBe(179.5)
    expect(centre.east).toBe(-179.5)
    expect(cells[61].lon).toBe(-179)
  })

  it('requests every cell and all variables in one URL', () => {
    const url = new URL(gridUrl(cells))
    expect(url.searchParams.get('latitude')!.split(',')).toHaveLength(cells.length)
    expect(url.searchParams.get('hourly')).toBe('temperature_2m,precipitation,cloud_cover')
    expect(url.searchParams.get('forecast_hours')).toBe('48')
    expect(url.searchParams.get('cell_selection')).toBe('nearest')
  })
})

describe('parseGrid', () => {
  const centre = { lat: 0, lon: 0 }
  const cells = gridCells(centre)

  it('indexes values by variable, time, then cell', () => {
    const field = parseGrid(gridBody(), centre, cells, new Date())
    expect(field.times.map((t) => t.toISOString())).toEqual([
      '2026-12-14T09:00:00.000Z',
      '2026-12-14T10:00:00.000Z',
      '2026-12-14T11:00:00.000Z',
    ])
    expect(field.values.temperature![2][7]).toBe(9)
    expect(field.values.cloudCover![0][0]).toBe(50)
    expect(field.bounds).toEqual({ west: -5.5, east: 5.5, south: -5.5, north: 5.5 })
  })

  it('keeps missing values as null, not zero', () => {
    const body = gridBody()
    body[3].hourly.temperature_2m[1] = null as unknown as number
    delete (body[4] as { hourly?: unknown }).hourly
    const field = parseGrid(body, centre, cells, new Date())
    expect(field.values.temperature![1][3]).toBeNull()
    expect(field.values.precipitation![0][4]).toBeNull()
    expect(field.values.precipitation![0][5]).toBe(0)
  })

  it('rejects a response with the wrong number of points', () => {
    expect(() => parseGrid(gridBody(5), centre, cells, new Date())).toThrow(WeatherServiceError)
  })
})

describe('fetchGrid', () => {
  it('reuses the cached grid for a nearby point', async () => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify(gridBody())))
    const a = await fetchGrid(-33.9, 18.4)
    const b = await fetchGrid(-34.4, 19.2)
    expect(b).toBe(a)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('surfaces rate limiting', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 429, headers: { 'retry-after': '30' } }))
    await expect(fetchGrid(0, 0)).rejects.toMatchObject({ kind: 'rate-limit', retryAfter: 30 })
  })
})
