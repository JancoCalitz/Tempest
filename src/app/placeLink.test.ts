import { describe, expect, it } from 'vitest'
import type { Place } from '../types/weather'
import { placeFromHash, placeHash } from './placeLink'
import { parseHash } from './routes'

const WITSAND: Place = {
  lat: -34.39577,
  lon: 20.83853,
  name: 'Witsand',
  region: 'Western Cape',
  country: 'South Africa',
  countryCode: 'ZA',
  origin: 'search',
}

describe('place links', () => {
  it('round-trips the section and the place', () => {
    const hash = placeHash('fishing', WITSAND)
    expect(parseHash(hash)).toBe('fishing')
    expect(placeFromHash(hash)).toMatchObject({ ...WITSAND, lat: -34.3958, lon: 20.8385 })
  })

  it('keeps accents and symbols in names', () => {
    const name = 'L’Agulhas & Süd?'
    expect(placeFromHash(placeHash('forecasts', { ...WITSAND, name }))?.name).toBe(name)
  })

  it('does not call the sender’s position "My location"', () => {
    const hash = placeHash('explore', { lat: -34.4, lon: 20.84, name: 'My location', origin: 'device' })
    expect(hash).not.toContain('name')
    expect(placeFromHash(hash)).toMatchObject({ lat: -34.4, lon: 20.84, name: undefined, origin: 'globe' })
  })

  it.each(['#/fishing', '#/fishing?lat=1', '#/fishing?lat=&lon=', '#/fishing?lat=99&lon=1', '#/fishing?lat=a&lon=b'])(
    'ignores %s',
    (hash) => expect(placeFromHash(hash)).toBeNull(),
  )
})
