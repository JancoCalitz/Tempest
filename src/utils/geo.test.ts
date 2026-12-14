import { describe, expect, it } from 'vitest'
import { clampLat, formatLatLon, normalizeLon } from './geo'

describe('normalizeLon', () => {
  it.each([
    [0, 0],
    [180, -180],
    [-180, -180],
    [190, -170],
    [-190, 170],
    [540, -180],
    [725, 5],
  ])('%d → %d', (input, expected) => {
    expect(normalizeLon(input)).toBeCloseTo(expected)
  })
})

describe('clampLat', () => {
  it('limits to the poles', () => {
    expect(clampLat(95)).toBe(90)
    expect(clampLat(-91)).toBe(-90)
    expect(clampLat(12.5)).toBe(12.5)
  })
})

describe('formatLatLon', () => {
  it('uses hemisphere letters', () => {
    expect(formatLatLon({ lat: -33.9249, lon: 18.4241 })).toBe('33.92° S, 18.42° E')
    expect(formatLatLon({ lat: 40.7128, lon: -74.006 })).toBe('40.71° N, 74.01° W')
  })

  it('drops the hemisphere for values that round to zero', () => {
    expect(formatLatLon({ lat: -0.001, lon: 0.004 })).toBe('0.00°, 0.00°')
  })

  it('gives the 180th meridian no hemisphere', () => {
    expect(formatLatLon({ lat: -10, lon: -179.999 })).toBe('10.00° S, 180.00°')
    expect(formatLatLon({ lat: -10, lon: 180 }, 0)).toBe('10° S, 180°')
    expect(formatLatLon({ lat: -10, lon: 179.99 })).toBe('10.00° S, 179.99° E')
  })

  it('wraps longitude and honours precision', () => {
    expect(formatLatLon({ lat: 51.5, lon: 359.9 }, 1)).toBe('51.5° N, 0.1° W')
  })
})
