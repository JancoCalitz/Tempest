import { createContext, use } from 'react'
import type { GeoPoint } from '../utils/geo'

export interface SelectionValue {
  /** The location the user picked on the globe (later: from search too). */
  selected: GeoPoint | null
  select: (point: GeoPoint) => void
  clear: () => void
}

export const SelectionContext = createContext<SelectionValue | null>(null)

export function useSelection(): SelectionValue {
  const value = use(SelectionContext)
  if (!value) throw new Error('useSelection must be used inside <SelectionProvider>')
  return value
}
