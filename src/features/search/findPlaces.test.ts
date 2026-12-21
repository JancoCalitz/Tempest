import { describe, expect, it } from 'vitest'
import type { Place } from '../../types/weather'
import { mergePlaces } from './findPlaces'

const p = (name: string, region: string, lat: number, lon: number): Place => ({ name, region, lat, lon, origin: 'search' })

describe('mergePlaces', () => {
  it('puts matching towns first and drops the same place from the second source', () => {
    const out = mergePlaces(
      'witsand',
      [p('Witsand', 'Western Cape', -34.396, 20.839)],
      [p('Witsand', 'George, Western Cape', -34.394, 20.846), p('Witsand', 'Atlantis, Western Cape', -33.586, 18.505)],
    )
    expect(out.map((x) => x.region)).toEqual(['Western Cape', 'Atlantis, Western Cape'])
  })

  it('learns from the map that a listed town is really a suburb', () => {
    const [first, ...rest] = mergePlaces(
      'Sea Point',
      [p('Sea Point', 'Western Cape', -33.917, 18.392)],
      [{ ...p('Sea Point', 'Cape Town, Western Cape', -33.917, 18.391), detail: 'suburb' }],
    )
    expect(first).toMatchObject({ region: 'Western Cape', detail: 'suburb' })
    expect(rest).toEqual([])
  })

  it('prefers the selected country, for towns and then suburbs of that name', () => {
    const at = (name: string, region: string, countryCode: string, lat: number): Place => ({ ...p(name, region, lat, 1), countryCode })
    const out = mergePlaces(
      'Claremont',
      [at('Claremont', 'California', 'US', 34), at('Claremont', 'Limpopo', 'ZA', -24)],
      [at('Claremont', 'Perth', 'AU', -31), at('Claremont', 'Cape Town', 'ZA', -33)],
      'ZA',
    )
    expect(out.map((x) => x.region)).toEqual(['Limpopo', 'Cape Town', 'California', 'Perth'])
  })

  it('puts streets ahead of towns that only partly match, and lists a street once per area', () => {
    const out = mergePlaces(
      'Main Road',
      [p('Maine', 'Somewhere', 1, 1)],
      [p('Main Road', 'Sea Point', -33.91, 18.39), p('Main Road', 'Sea Point', -33.99, 18.39), p('Main Road', 'Paarl', -33.7, 18.96)],
    )
    expect(out.map((x) => `${x.name}, ${x.region}`)).toEqual(['Main Road, Sea Point', 'Main Road, Paarl', 'Maine, Somewhere'])
  })
})
