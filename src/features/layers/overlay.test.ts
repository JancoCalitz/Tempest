import { describe, expect, it } from 'vitest'
import type { GridField } from '../../types/weather'
import { NO_DATA_COLOR, gridLayer } from './layerCatalog'
import { buildOverlay, sampleAt } from './overlay'
import { PIXELS_PER_DEGREE } from './raster'

const valueAt = (...args: Parameters<typeof sampleAt>) => sampleAt(...args)?.value ?? null

const cells = [
  { lat: 0, lon: 179, west: 178.5, east: 179.5, south: -0.5, north: 0.5 },
  { lat: 0, lon: -180, west: 179.5, east: -179.5, south: -0.5, north: 0.5 },
  { lat: 0, lon: -179, west: -179.5, east: -178.5, south: -0.5, north: 0.5 },
]

const field: GridField = {
  centre: { lat: 0, lon: -180 },
  spacing: 1,
  bounds: { west: 178.5, east: -178.5, south: -0.5, north: 0.5 },
  cells,
  times: [new Date(0), new Date(3_600_000)],
  values: {
    temperature: [
      [20, null, -40],
      [21, 22, 23],
    ],
    precipitation: [
      [0, 0.3, null],
      [0, 0, 0],
    ],
    cloudCover: [
      [0, 0, 0],
      [0, 0, 0],
    ],
  },
  source: { provider: 'Open-Meteo', url: 'https://open-meteo.com/', retrievedAt: new Date(0) },
}

const temperature = gridLayer('temperature')!
const precipitation = gridLayer('precipitation')!

describe('buildOverlay', () => {
  it('renders the chosen time as an image over the grid bounds', () => {
    const o = buildOverlay(temperature, field, 0, 0.7)
    expect(o.opacity).toBe(0.7)
    expect(o.bounds).toEqual(field.bounds)
    // Across the antimeridian: 3° wide, 1° tall.
    expect(o.raster.width).toBe(3 * PIXELS_PER_DEGREE)
    expect(o.raster.height).toBe(PIXELS_PER_DEGREE)
  })

  it('changes with the valid time', () => {
    const a = buildOverlay(temperature, field, 0, 1).raster.data
    const b = buildOverlay(temperature, field, 1, 1).raster.data
    expect(a).not.toEqual(b)
  })

  it('shows missing values as no data', () => {
    const { data, width } = buildOverlay(precipitation, field, 0, 1).raster
    const k = (Math.floor(PIXELS_PER_DEGREE / 2) * width + Math.floor(2.5 * PIXELS_PER_DEGREE)) * 4
    expect(Array.from(data.slice(k, k + 4))).toEqual([
      ...[1, 3, 5].map((i) => parseInt(NO_DATA_COLOR.slice(i, i + 2), 16)),
      255,
    ])
  })
})

describe('sampleAt', () => {
  it('names the grid point the value belongs to', () => {
    expect(sampleAt(field, temperature, 0, 0.2, 179.2)?.cell.lon).toBe(179)
    expect(sampleAt(field, temperature, 0, 10, 179)).toBeNull()
  })

  it('reads the cell containing the point, across the antimeridian', () => {
    expect(valueAt(field, temperature, 0, 0.2, 179.2)).toBe(20)
    expect(valueAt(field, temperature, 1, 0.1, 179.9)).toBe(22)
    expect(valueAt(field, temperature, 1, 0, -179.1)).toBe(23)
  })

  it('returns null outside the grid and for missing values', () => {
    expect(valueAt(field, temperature, 0, 10, 179)).toBeNull()
    expect(valueAt(field, temperature, 0, 0, -180)).toBeNull()
  })
})
