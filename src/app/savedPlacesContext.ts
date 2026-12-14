import { createContext, use } from 'react'
import type { Place } from '../types/weather'

export interface SavedPlacesValue {
  places: Place[]
  isSaved: (place: { lat: number; lon: number }) => boolean
  /** Adds a place; returns false when the list is full. */
  save: (place: Place) => boolean
  remove: (place: { lat: number; lon: number }) => void
  full: boolean
}

export const SavedPlacesContext = createContext<SavedPlacesValue | null>(null)

export function useSavedPlaces(): SavedPlacesValue {
  const value = use(SavedPlacesContext)
  if (!value) throw new Error('useSavedPlaces must be used inside <SavedPlacesProvider>')
  return value
}
