import { describe, expect, it } from 'vitest'
import type { GridCell, GridField } from '../../types/weather'
import { NO_DATA_COLOR, gridLayer } from './layerCatalog'
import { PIXELS_PER_DEGREE, interpolate, renderRaster } from './raster'

/** A 3×3 grid at 1°, north row first, centred on (0, 20). */
function grid(values: (number | null)[]): { field: GridField; values: (number | null)[] } {
  const cells: GridCell[] = []
  for (const lat of [1, 0, -1]) {
    for (const lon of [19, 20, 21]) {
      cells.push({ lat, lon, west: lon - 0.5, east: lon + 0.5, south: lat - 0.5, north: lat + 0.5 })
    }
  }
  const field: GridField = {
    centre: { lat: 0, lon: 20 },
    spacing: 1,
    bounds: { west: 18.5, east: 21.5, south: -1.5, north: 1.5 },
    cells,
    times: [new Date(0)],
    values: { temperature: [values], precipitation: [values], cloudCover: [values] },
    source: { provider: 'Open-Meteo', url: 'https://open-meteo.com/', retrievedAt: new Date(0) },
  }
  return { field, values }
}

const precipitation = gridLayer('precipitation')!

/** RGBA of the pixel nearest to (lat, lon). */
function pixel(field: GridField, raster: ReturnType<typeof renderRaster>, lat: number, lon: number) {
  const x = Math.floor((lon - field.bounds.west) * PIXELS_PER_DEGREE)
  const y = Math.floor((field.bounds.north - lat) * PIXELS_PER_DEGREE)
  const k = (y * raster.width + x) * 4
  return Array.from(raster.data.slice(k, k + 4))
}

const hex = (css: string) => [1, 3, 5].map((i) => parseInt(css.slice(i, i + 2), 16))

describe('interpolate', () => {
  const v = [0, 0, 0, 0, 4, 0, 0, 0, 0]

  it('returns grid values exactly at grid points', () => {
    expect(interpolate(v, 3, 3, 1, 1)).toBe(4)
    expect(interpolate(v, 3, 3, 0, 0)).toBe(0)
  })

  it('varies smoothly between grid points without overshooting', () => {
    const half = interpolate(v, 3, 3, 1, 1.5)!
    expect(half).toBeGreaterThan(0)
    expect(half).toBeLessThan(4)
    // Never below the smallest neighbour: no negative rain.
    for (let t = 0; t <= 2; t += 0.1) expect(interpolate(v, 3, 3, t, t)!).toBeGreaterThanOrEqual(0)
  })

  it('is null where the nearest grid point has no value', () => {
    const holes = [1, 1, 1, 1, null, 1, 1, 1, 1]
    expect(interpolate(holes, 3, 3, 1, 1)).toBeNull()
    expect(interpolate(holes, 3, 3, 1.3, 0.8)).toBeNull()
  })

  it('falls back to the values that exist next to a gap', () => {
    const holes = [2, 2, 2, 2, null, 2, 2, 2, 2]
    expect(interpolate(holes, 3, 3, 0.4, 1.5)).toBe(2)
  })

  it('handles a single row', () => {
    expect(interpolate([0, 2], 1, 2, 0, 0.5)).toBeCloseTo(1)
  })
})

describe('renderRaster', () => {
  it('covers the bounds at a fixed resolution', () => {
    const { field, values } = grid(Array(9).fill(0))
    const r = renderRaster(field, values, precipitation.scale, 1)
    expect(r.width).toBe(3 * PIXELS_PER_DEGREE)
    expect(r.height).toBe(3 * PIXELS_PER_DEGREE)
    expect(r.data.length).toBe(r.width * r.height * 4)
  })

  it('leaves "no fill" values transparent', () => {
    const { field, values } = grid(Array(9).fill(0))
    const r = renderRaster(field, values, precipitation.scale, 1)
    expect(r.data.every((b, i) => i % 4 !== 3 || b === 0)).toBe(true)
  })

  it('uses the exact band colour away from band edges', () => {
    const { field, values } = grid(Array(9).fill(1))
    const r = renderRaster(field, values, precipitation.scale, 0.5)
    expect(pixel(field, r, 0, 20)).toEqual([...hex('#6aabf1'), 128])
  })

  it('marks missing data as no data, never as a value', () => {
    const { field, values } = grid([1, 1, 1, 1, null, 1, 1, 1, 1])
    const r = renderRaster(field, values, precipitation.scale, 1)
    expect(pixel(field, r, 0, 20)).toEqual([...hex(NO_DATA_COLOR), 255])
    expect(pixel(field, r, 1, 19)).toEqual([...hex('#6aabf1'), 255])
  })

  it('puts the north row at the top of the image', () => {
    const { field, values } = grid([8, 8, 8, 0, 0, 0, 0, 0, 0])
    const r = renderRaster(field, values, precipitation.scale, 1)
    expect(pixel(field, r, 1.4, 20)).toEqual([...hex('#1b64be'), 255])
    expect(pixel(field, r, -1.4, 20)[3]).toBe(0)
  })

  it('softens the edge of a rain area instead of a hard step', () => {
    const { field, values } = grid([0, 0, 0, 0, 0.4, 0, 0, 0, 0])
    const r = renderRaster(field, values, precipitation.scale, 1)
    const alphas = Array.from({ length: 106 }, (_, i) => i / 100).map((d) => pixel(field, r, 0, 20 + d)[3])
    // Opaque at the grid point, fading out, with partial alpha in between.
    expect(alphas[0]).toBe(255)
    expect(alphas.at(-1)).toBe(0)
    expect(alphas.some((a) => a > 0 && a < 255)).toBe(true)
    for (let i = 1; i < alphas.length; i++) expect(alphas[i]).toBeLessThanOrEqual(alphas[i - 1])
  })
})
