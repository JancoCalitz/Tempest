import { describe, expect, it } from 'vitest'
import { HAIL_HOURLY_VARIABLES, hailEstimate, mixingRatio, windVector, type HailInputs } from './hail'

/** A Highveld-like summer afternoon at sea level, built so each ingredient is known. */
function inputs(o: Partial<HailInputs> = {}, level500: Partial<HailInputs['levels'][500]> = {}): HailInputs {
  const calm = { temperature: null, dewPoint: null, height: null, speed: null, direction: null }
  return {
    elevation: 0,
    cape: 2000,
    freezingLevel: 4000,
    surfacePressure: 1000,
    dewPoint2m: 25, // moist: limited to 13.6 g/kg
    wind10m: { speed: 0, direction: 0 },
    levels: {
      850: { ...calm, dewPoint: 10, height: 1500, speed: 10, direction: 270 },
      700: { temperature: 2, dewPoint: 0, height: 3000, speed: 15, direction: 270 },
      500: { temperature: -12, dewPoint: -20, height: 5000, speed: 20, direction: 270, ...level500 },
      400: { ...calm, height: 7000, speed: 20, direction: 270 },
      300: { ...calm, height: 9000, speed: 30, direction: 270 },
    },
    ...o,
  }
}

describe('mixingRatio', () => {
  it('matches standard values', () => {
    expect(mixingRatio(1000, 20)).toBeCloseTo(14.9, 1)
    expect(mixingRatio(850, 10)).toBeCloseTo(9.1, 1)
  })
})

describe('windVector', () => {
  it('points where the wind blows to', () => {
    const [u, v] = windVector(10, 270) // from the west
    expect(u).toBeCloseTo(10)
    expect(v).toBeCloseTo(0)
  })
})

describe('hailEstimate (SPC SHIP)', () => {
  it('applies the formula with SPC’s limits', () => {
    const e = hailEstimate(inputs())!
    expect(e.lapseRate).toBeCloseTo(7)
    expect(e.mixingRatio).toBe(13.6)
    expect(e.shear).toBeCloseTo(20)
    // 2000 × 13.6 × 7 × 12 × 20 / 42 000 000
    expect(e.ship).toBeCloseTo(1.088, 3)
  })

  it('limits shear to 7–27 m/s and caps the 500 hPa temperature at −5.5 °C', () => {
    const strong = hailEstimate(inputs({}, { speed: 60 }))!
    expect(strong.shear).toBe(27)
    const warm = hailEstimate(inputs({}, { temperature: -2 }))!
    expect(warm.temp500).toBe(-5.5)
  })

  it('scales down for weak CAPE, a weak lapse rate and a low freezing level', () => {
    const base = hailEstimate(inputs())!.ship
    expect(hailEstimate(inputs({ cape: 650 }))!.ship).toBeCloseTo(base * (650 / 2000) * 0.5, 4)
    expect(hailEstimate(inputs({ freezingLevel: 1200 }))!.ship).toBeCloseTo(base * 0.5, 4)
  })

  it('gives 0 in an inversion instead of a misleading positive value', () => {
    const inversion = hailEstimate(inputs({}, { temperature: 4 }))!
    expect(inversion.lapseRate).toBeLessThan(0)
    expect(inversion.ship).toBe(0)
  })

  it('measures shear to 6 km above the ground, not above sea level', () => {
    // Raised ground: 6 km above it is 7500 m, between the 400 and 300 hPa winds.
    const high = hailEstimate(inputs({ elevation: 1500, surfacePressure: 850 }))!
    expect(high.shear).toBeCloseTo(20 + (500 / 2000) * 10)
  })

  it('gives no value when any input is missing, never zero', () => {
    expect(hailEstimate(inputs({ cape: null }))).toBeNull()
    expect(hailEstimate(inputs({}, { temperature: null }))).toBeNull()
    expect(hailEstimate(inputs({ elevation: null }))).toBeNull()
  })

  it('asks Open-Meteo for every level it uses', () => {
    expect(HAIL_HOURLY_VARIABLES).toContain('geopotential_height_500hPa')
    expect(HAIL_HOURLY_VARIABLES).toContain('wind_direction_300hPa')
    expect(new Set(HAIL_HOURLY_VARIABLES).size).toBe(HAIL_HOURLY_VARIABLES.length)
  })
})
