import { useMemo, useState, type ReactNode } from 'react'
import type { GeoPoint } from '../utils/geo'
import { SelectionContext, type SelectionValue } from './selectionContext'

export function SelectionProvider({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState<GeoPoint | null>(null)
  const value = useMemo<SelectionValue>(
    () => ({ selected, select: setSelected, clear: () => setSelected(null) }),
    [selected],
  )
  return <SelectionContext value={value}>{children}</SelectionContext>
}
