import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PACE, clearPhotonCache, expandStreet, searchAddresses } from './photon'

const fetchMock = vi.fn<(url: string) => Promise<Response>>()
const feature = (properties: Record<string, unknown>, coordinates: unknown = [18.39, -33.91]) => ({
  geometry: { coordinates },
  properties: { country: 'South Africa', countrycode: 'ZA', state: 'Western Cape', city: 'Cape Town', ...properties },
})
const answer = (...features: unknown[]) => new Response(JSON.stringify({ features }))
const asked = (call: number) => new URL(fetchMock.mock.calls[call][0]).searchParams
const mainRoad = feature({ type: 'street', name: 'Main Road', district: 'Sea Point' })
const maine = feature({ type: 'house', housenumber: '12', street: 'Old Sea Point Road', city: 'Cape Elizabeth', state: 'Maine', country: 'United States', countrycode: 'US' })

beforeEach(() => {
  clearPhotonCache()
  Object.assign(PACE, { spacing: 0, retry: 0 })
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('searchAddresses', () => {
  it('reads suburbs, dropping ward numbers, farmyards and malformed entries', async () => {
    fetchMock.mockResolvedValue(
      answer(
        feature({ type: 'locality', osm_value: 'suburb', name: 'Garsfontein', district: 'Tshwane Ward 44', city: 'Pretoria', state: 'Gauteng' }, [28.3, -25.79]),
        feature({ type: 'locality', osm_value: 'farmyard', name: 'Garsfontein' }),
        feature({ type: 'locality', name: 'Broken' }, ['x', 1]),
        feature({ type: 'locality', osm_value: 'town', name: 'Struisbaai', city: 'Cape Agulhas Local Municipality' }),
      ),
    )
    const { places } = await searchAddresses('Garsfontein', { lat: -25.7461, lon: 28.1881 })
    expect(places).toEqual([
      { lat: -25.79, lon: 28.3, name: 'Garsfontein', region: 'Pretoria, Gauteng', country: 'South Africa', countryCode: 'ZA', detail: 'suburb', origin: 'search' },
      expect.objectContaining({ name: 'Struisbaai', region: 'Western Cape' }),
    ])
    expect(places[1].detail).toBeUndefined()
    // Only a rough position leaves the browser.
    expect(asked(0).get('lat')).toBe('-25.7')
    expect(asked(0).get('lon')).toBe('28.2')
  })

  it('names an exact address by its number and street', async () => {
    fetchMock.mockResolvedValue(answer(feature({ type: 'house', name: 'City Hall', housenumber: '10', street: 'Main Road' }), maine))
    const out = await searchAddresses('10 Main Rd', null)
    expect(out.places.map((p) => p.name)).toEqual(['10 Main Road'])
    expect(out.places[0].detail).toBe('address')
    expect(out.missingNumber).toBeNull()
    expect(asked(0).get('q')).toBe('10 Main Road')
    expect(asked(0).has('lat')).toBe(false)
  })

  it('offers the street, never the same number elsewhere, when the number is not on the map', async () => {
    fetchMock.mockResolvedValueOnce(answer(maine)).mockResolvedValueOnce(answer(mainRoad))
    const out = await searchAddresses('12 Main Road, Sea Point', null)
    expect(asked(1).get('q')).toBe('Main Road, Sea Point')
    expect(out).toEqual({ places: [expect.objectContaining({ name: 'Main Road', region: 'Sea Point, Cape Town, Western Cape' })], missingNumber: '12' })
  })

  it('places a street from what stands on it when shops crowd it out', async () => {
    const shop = feature({ type: 'house', name: 'Sea Point Hire', street: 'Main Road', district: 'Sea Point' })
    const elsewhere = feature({ type: 'house', name: 'Sea Point Cafe', street: 'Main Road', city: 'Paarl' })
    fetchMock.mockImplementation(async () => answer(elsewhere, shop))
    const numbered = await searchAddresses('12 Main Road, Sea Point', null)
    expect(numbered).toEqual({ places: [expect.objectContaining({ name: 'Main Road', region: 'Sea Point, Cape Town, Western Cape' })], missingNumber: '12' })
    const plain = await searchAddresses('Main Road, Sea Point', null)
    expect(plain.places.map((p) => p.name)).toEqual(['Main Road', 'Sea Point Cafe', 'Sea Point Hire'])
  })

  it('keeps names with a number in them', async () => {
    fetchMock.mockResolvedValue(answer(feature({ type: 'street', name: 'Route 62' })))
    const out = await searchAddresses('Route 62', null)
    expect(out.places[0].name).toBe('Route 62')
    expect(out.missingNumber).toBeNull()
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('spaces requests out, and never sends one typed past while waiting', async () => {
    PACE.spacing = 60
    fetchMock.mockImplementation(async () => answer(mainRoad))
    await searchAddresses('Main', null)
    const typing = new AbortController()
    const stale = searchAddresses('Main R', null, typing.signal)
    typing.abort()
    await expect(stale).rejects.toThrow('cancelled')
    const started = Date.now()
    await searchAddresses('Main Road', null)
    expect(Date.now() - started).toBeGreaterThan(20)
    expect(fetchMock.mock.calls.map((_, i) => asked(i).get('q'))).toEqual(['Main', 'Main Road'])
  })

  it('tries once more when refused', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(answer(mainRoad))
    expect((await searchAddresses('Main Road', null)).places).toHaveLength(1)
  })

  it('reports a failure, does not cache it, and skips very short queries', async () => {
    fetchMock.mockImplementation(async () => new Response('', { status: 503 }))
    await expect(searchAddresses('Main Road', null)).rejects.toThrow('503')
    fetchMock.mockImplementation(async () => answer(mainRoad))
    expect((await searchAddresses('Main Road', null)).places).toHaveLength(1)
    expect((await searchAddresses('Ma', null)).places).toEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})

it('spells out street types without touching Saint or Doctor', () => {
  expect(expandStreet('5 Long St, Cape Town')).toBe('5 Long Street, Cape Town')
  expect(expandStreet('St Francis Bay')).toBe('St Francis Bay')
  expect(expandStreet('Dr Malan Dr')).toBe('Dr Malan Drive')
})
