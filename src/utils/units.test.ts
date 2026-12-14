import { describe, expect, it } from 'vitest'
import { describeWeather } from './weatherCodes'
import { dayKey, formatAge, formatClock, formatHour, relativeDay } from './time'
import {
  IMPERIAL,
  METRIC,
  NO_DATA,
  compassPoint,
  convertPrecipitation,
  convertTemperature,
  convertWind,
  formatDuration,
  formatPercent,
  formatPrecipitation,
  formatTemperature,
  formatVisibility,
  formatWind,
} from './units'

describe('conversions', () => {
  it('converts temperature', () => {
    expect(convertTemperature(0, 'f')).toBe(32)
    expect(convertTemperature(100, 'f')).toBe(212)
    expect(convertTemperature(-40, 'f')).toBe(-40)
    expect(convertTemperature(21.5, 'c')).toBe(21.5)
  })

  it('converts wind', () => {
    expect(convertWind(36, 'ms')).toBeCloseTo(10)
    expect(convertWind(1.609344, 'mph')).toBeCloseTo(1)
    expect(convertWind(1.852, 'kn')).toBeCloseTo(1)
    expect(convertWind(20, 'kmh')).toBe(20)
  })

  it('converts precipitation', () => {
    expect(convertPrecipitation(25.4, 'in')).toBeCloseTo(1)
  })
})

describe('formatting', () => {
  it('labels units and rounds sensibly', () => {
    expect(formatTemperature(27.6, 'c')).toBe('28 °C')
    expect(formatTemperature(27.6, 'f')).toBe('82 °F')
    expect(formatTemperature(27.6, 'c', false)).toBe('28°')
    expect(formatWind(7.6, 'kmh')).toBe('8 km/h')
    expect(formatWind(7.6, 'ms')).toBe('2.1 m/s')
    expect(formatPrecipitation(0.25, 'mm')).toBe('0.3 mm')
    expect(formatPrecipitation(2.54, 'in')).toBe('0.10 in')
    expect(formatPercent(31)).toBe('31%')
  })

  it('never renders "-0"', () => {
    expect(formatTemperature(-0.3, 'c')).toBe('0 °C')
  })

  it('renders missing values as a dash, not zero', () => {
    for (const out of [
      formatTemperature(null, 'c'),
      formatWind(null, 'kmh'),
      formatPrecipitation(null, 'mm'),
      formatPercent(null),
      compassPoint(null),
    ]) {
      expect(out).toBe(NO_DATA)
    }
  })

  it('maps wind direction to compass points', () => {
    expect(compassPoint(0)).toBe('N')
    expect(compassPoint(315)).toBe('NW')
    expect(compassPoint(359)).toBe('N')
    expect(compassPoint(-90)).toBe('W')
    expect(compassPoint(191)).toBe('S')
  })
})

describe('visibility and duration', () => {
  it('formats visibility in the chosen system, capping long ranges', () => {
    expect(formatVisibility(37_040, METRIC)).toBe('Over 10 km')
    expect(formatVisibility(4_200, METRIC)).toBe('4 km')
    expect(formatVisibility(600, METRIC)).toBe('0.6 km')
    expect(formatVisibility(4_200, IMPERIAL)).toBe('3 mi')
    expect(formatVisibility(37_040, IMPERIAL)).toBe('Over 6 mi')
    expect(formatVisibility(null, METRIC)).toBe('—')
  })

  it('formats durations', () => {
    expect(formatDuration(51_815)).toBe('14 h 24 min')
    expect(formatDuration(7_200)).toBe('2 h')
    expect(formatDuration(1_500)).toBe('25 min')
    expect(formatDuration(null)).toBe('—')
  })
})

describe('time in the location timezone', () => {
  // 2026-12-14T08:30:00Z
  const instant = new Date(Date.UTC(2026, 11, 14, 8, 30))

  it('formats clock time in the target timezone', () => {
    expect(formatClock(instant, 'Africa/Johannesburg', '24h')).toBe('10:30')
    expect(formatClock(instant, 'America/New_York', '24h')).toBe('03:30')
    expect(formatClock(instant, 'America/New_York', '12h')).toMatch(/^3:30\s?am$/i)
    expect(formatHour(instant, 'UTC', '12h')).toMatch(/^8\s?am$/i)
  })

  it('computes calendar days per timezone', () => {
    expect(dayKey(instant, 'Pacific/Auckland')).toBe('2026-12-14')
    expect(dayKey(new Date(Date.UTC(2026, 11, 14, 23)), 'Pacific/Auckland')).toBe('2026-12-15')
  })

  it('labels today and tomorrow relative to the location', () => {
    const now = instant
    expect(relativeDay(instant, 'UTC', now)).toBe('Today')
    expect(relativeDay(new Date(Date.UTC(2026, 11, 15, 12)), 'UTC', now)).toBe('Tomorrow')
    expect(relativeDay(new Date(Date.UTC(2026, 11, 17, 12)), 'UTC', now)).toBe('Thu 17 Dec')
  })

  it('formats data age', () => {
    const now = new Date(Date.UTC(2026, 11, 14, 9))
    expect(formatAge(new Date(Date.UTC(2026, 11, 14, 8, 59, 40)), now)).toBe('just now')
    expect(formatAge(new Date(Date.UTC(2026, 11, 14, 8, 45)), now)).toBe('15 min ago')
    expect(formatAge(new Date(Date.UTC(2026, 11, 14, 7)), now)).toBe('2 hours ago')
  })
})

describe('describeWeather', () => {
  it('describes known codes and flags unknown ones', () => {
    expect(describeWeather(0)).toBe('Clear sky')
    expect(describeWeather(95)).toBe('Thunderstorm')
    expect(describeWeather(42)).toBe('Unrecognised weather code 42')
    expect(describeWeather(null)).toBe('Conditions unavailable')
  })
})
