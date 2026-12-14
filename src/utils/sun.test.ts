import { describe, expect, it } from 'vitest'
import { sunState, sunText } from './sun'

// Open-Meteo, Longyearbyen and McMurdo, 15 Dec 2026.
const midnight = new Date('2026-12-14T23:00:00Z')
const polarNight = { sunrise: midnight, sunset: midnight, daylightDuration: 0 }
const midnightSun = { sunrise: midnight, sunset: new Date(midnight.getTime() + 86_400_000), daylightDuration: 86_400 }
const ordinary = { sunrise: new Date('2026-12-15T03:28:00Z'), sunset: new Date('2026-12-15T17:52:00Z'), daylightDuration: 51_840 }
const clock = (d: Date | null) => (d ? d.toISOString().slice(11, 16) : '—')

describe('sunState', () => {
  it('recognises polar night and midnight sun from the daylight duration', () => {
    expect(sunState(polarNight)).toBe('polar-night')
    expect(sunState(midnightSun)).toBe('midnight-sun')
    expect(sunState(ordinary)).toBe('normal')
  })

  it('falls back to the times when the duration is missing', () => {
    expect(sunState({ ...polarNight, daylightDuration: null })).toBe('polar-night')
    expect(sunState({ ...midnightSun, daylightDuration: null })).toBe('midnight-sun')
    expect(sunState({ ...ordinary, daylightDuration: null })).toBe('normal')
  })
})

describe('sunText', () => {
  it('never shows placeholder midnight times as sunrise or sunset', () => {
    expect(sunText(polarNight, 'sunrise', clock)).toBe('None (polar night)')
    expect(sunText(midnightSun, 'sunset', clock)).toBe('None (midnight sun)')
    expect(sunText(ordinary, 'sunrise', clock)).toBe('03:28')
    expect(sunText(undefined, 'sunset', clock)).toBe('—')
  })
})
