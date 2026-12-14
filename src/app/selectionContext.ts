import { createContext, use } from 'react'
import type { Place } from '../types/weather'

export interface SelectionValue {
  /** The location the user chose, from search or by clicking the globe. */
  selected: Place | null
  select: (place: Place) => void
  clear: () => void
}

export const SelectionContext = createContext<SelectionValue | null>(null)

export function useSelection(): SelectionValue {
  const value = use(SelectionContext)
  if (!value) throw new Error('useSelection must be used inside <SelectionProvider>')
  return value
}
