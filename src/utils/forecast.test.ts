import { describe, expect, it } from 'vitest'
import type { DailyPoint, HourlyPoint } from '../types/weather'
import { LOWER_CONFIDENCE_FROM_DAY, splitByConfidence, upcomingHours } from './forecast'

const hour = (iso: string): HourlyPoint => ({
  time: new Date(iso),
  temperature: 20,
  precipitationProbability: null,
  precipitation: null,
  weatherCode: null,
  windSpeed: null,
  windDirection: null,
  windGusts: null,
  apparentTemperature: null,
  humidity: null,
  dewPoint: null,
  cloudCover: null,
  uvIndex: null,
  visibility: null,
  cape: null,
})

describe('upcomingHours', () => {
  const hours = ['00', '01', '02', '03', '04'].map((h) => hour(`2026-12-14T${h}:00:00Z`))

  it('starts at the hour containing now', () => {
    const out = upcomingHours(hours, new Date('2026-12-14T02:40:00Z'), 10)
    expect(out.map((h) => h.time.getUTCHours())).toEqual([2, 3, 4])
  })

  it('limits the count', () => {
    expect(upcomingHours(hours, new Date('2026-12-14T00:00:00Z'), 2)).toHaveLength(2)
  })
})

describe('splitByConfidence', () => {
  it('splits at the lower-confidence boundary', () => {
    const days = Array.from({ length: 16 }, (_, i) => ({ date: new Date(i * 86_400_000) }) as DailyPoint)
    const { nearTerm, extended } = splitByConfidence(days)
    expect(nearTerm).toHaveLength(LOWER_CONFIDENCE_FROM_DAY)
    expect(extended).toHaveLength(16 - LOWER_CONFIDENCE_FROM_DAY)
  })
})
