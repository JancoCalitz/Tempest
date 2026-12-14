import { useMemo, useState, type ReactNode } from 'react'
import type { UnitPreferences } from '../utils/units'
import { UnitsContext } from './unitsContext'
import { loadUnits, saveUnits } from './unitsStorage'

export function UnitsProvider({ children }: { children: ReactNode }) {
  const [units, setState] = useState<UnitPreferences>(() => loadUnits())
  const value = useMemo(
    () => ({
      units,
      setUnits: (next: UnitPreferences) => {
        setState(next)
        saveUnits(next)
      },
    }),
    [units],
  )
  return <UnitsContext value={value}>{children}</UnitsContext>
}
