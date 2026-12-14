import { describe, expect, it } from 'vitest'
import { MAX_SAVED_PLACES, PLACES_STORAGE_KEY, loadPlaces, placeKey, savePlaces } from './savedPlacesStorage'

function memory(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [[PLACES_STORAGE_KEY, initial]])
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  }
}

describe('saved places storage', () => {
  it('round-trips places', () => {
    const store = memory()
    savePlaces([{ lat: -33.93, lon: 18.42, name: 'Cape Town', origin: 'search' }], store)
    expect(loadPlaces(store)).toEqual([
      { lat: -33.93, lon: 18.42, name: 'Cape Town', origin: 'search', region: undefined, country: undefined, countryCode: undefined, timezone: undefined },
    ])
  })

  it('drops malformed, out-of-range and duplicate entries', () => {
    const store = memory(
      JSON.stringify([
        { lat: 10, lon: 20, name: 'A' },
        { lat: 10.001, lon: 20.002, name: 'A again' },
        { lat: 'x', lon: 1 },
        { lat: 95, lon: 0 },
        null,
        { lat: 1, lon: 2, name: 42, origin: 'globe' },
      ]),
    )
    const places = loadPlaces(store)
    expect(places.map((p) => p.name)).toEqual(['A', undefined])
    expect(places[1].origin).toBe('globe')
  })

  it('survives corrupt JSON and caps the list', () => {
    expect(loadPlaces(memory('{not json'))).toEqual([])
    const many = Array.from({ length: 20 }, (_, i) => ({ lat: i, lon: i }))
    expect(loadPlaces(memory(JSON.stringify(many)))).toHaveLength(MAX_SAVED_PLACES)
  })

  it('treats points within about a kilometre as the same place', () => {
    expect(placeKey({ lat: -33.9249, lon: 18.4241 })).toBe(placeKey({ lat: -33.9201, lon: 18.4199 }))
  })
})
