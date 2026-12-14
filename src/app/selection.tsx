import { useMemo, useState, type ReactNode } from 'react'
import type { Place } from '../types/weather'
import { SelectionContext, type SelectionValue } from './selectionContext'

export function SelectionProvider({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState<Place | null>(null)
  const value = useMemo<SelectionValue>(
    () => ({ selected, select: setSelected, clear: () => setSelected(null) }),
    [selected],
  )
  return <SelectionContext value={value}>{children}</SelectionContext>
}
