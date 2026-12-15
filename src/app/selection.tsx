import { useMemo, useState, type ReactNode } from 'react'
import type { Place } from '../types/weather'
import { loadLastPlace, saveLastPlace } from './lastPlaceStorage'
import { SelectionContext, type SelectionValue } from './selectionContext'

export function SelectionProvider({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState<Place | null>(() => loadLastPlace())
  const value = useMemo<SelectionValue>(() => {
    const choose = (place: Place | null) => {
      setSelected(place)
      saveLastPlace(place)
    }
    return { selected, select: choose, clear: () => choose(null) }
  }, [selected])
  return <SelectionContext value={value}>{children}</SelectionContext>
}
