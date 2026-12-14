import { createContext, use } from 'react'
import { METRIC, type UnitPreferences } from '../utils/units'

export interface UnitsValue {
  units: UnitPreferences
  setUnits: (next: UnitPreferences) => void
}

export const UnitsContext = createContext<UnitsValue>({ units: METRIC, setUnits: () => {} })

export function useUnits(): UnitsValue {
  return use(UnitsContext)
}
