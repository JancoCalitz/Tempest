import { useCallback, useMemo, useState, type ReactNode } from 'react'
import type { Place } from '../types/weather'
import { SavedPlacesContext, type SavedPlacesValue } from './savedPlacesContext'
import { MAX_SAVED_PLACES, loadPlaces, placeKey, savePlaces } from './savedPlacesStorage'

export function SavedPlacesProvider({ children }: { children: ReactNode }) {
  const [places, setPlaces] = useState<Place[]>(() => loadPlaces())

  const update = useCallback((next: (current: Place[]) => Place[]) => {
    setPlaces((current) => {
      const result = next(current)
      savePlaces(result)
      return result
    })
  }, [])

  const keys = useMemo(() => new Set(places.map(placeKey)), [places])
  const full = places.length >= MAX_SAVED_PLACES

  const save = useCallback(
    (place: Place) => {
      if (full) return false
      // Store only what identifies the place; selection flags stay out of storage.
      const entry: Place = {
        lat: place.lat,
        lon: place.lon,
        name: place.name,
        region: place.region,
        country: place.country,
        countryCode: place.countryCode,
        timezone: place.timezone,
        origin: place.origin,
        ...(place.detail && { detail: place.detail }),
      }
      update((current) => (current.some((p) => placeKey(p) === placeKey(entry)) ? current : [...current, entry]))
      return true
    },
    [full, update],
  )

  const remove = useCallback(
    (place: { lat: number; lon: number }) => update((current) => current.filter((p) => placeKey(p) !== placeKey(place))),
    [update],
  )

  const value = useMemo<SavedPlacesValue>(
    () => ({ places, isSaved: (p) => keys.has(placeKey(p)), save, remove, full }),
    [places, keys, save, remove, full],
  )
  return <SavedPlacesContext value={value}>{children}</SavedPlacesContext>
}
