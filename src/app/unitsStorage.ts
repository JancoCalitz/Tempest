import { METRIC, UNIT_LABELS, type UnitPreferences } from '../utils/units'
import { browserStorage } from '../utils/storage'

// Stored in this browser only (localStorage). Not synced across devices.
export const UNITS_STORAGE_KEY = 'tempest.units.v1'

function pick<K extends keyof UnitPreferences>(raw: unknown, key: K): UnitPreferences[K] {
  const allowed = Object.keys(UNIT_LABELS[key]) as UnitPreferences[K][]
  return allowed.includes(raw as UnitPreferences[K]) ? (raw as UnitPreferences[K]) : METRIC[key]
}

/** Reads stored preferences; anything missing or invalid falls back to metric. */
export function loadUnits(storage: Pick<Storage, 'getItem'> | undefined = browserStorage()): UnitPreferences {
  try {
    const raw: unknown = JSON.parse(storage?.getItem(UNITS_STORAGE_KEY) ?? 'null')
    if (typeof raw !== 'object' || raw === null) return METRIC
    const r = raw as Record<string, unknown>
    return {
      temperature: pick(r.temperature, 'temperature'),
      wind: pick(r.wind, 'wind'),
      precipitation: pick(r.precipitation, 'precipitation'),
      clock: pick(r.clock, 'clock'),
    }
  } catch {
    return METRIC
  }
}

export function saveUnits(units: UnitPreferences, storage: Pick<Storage, 'setItem'> | undefined = browserStorage()) {
  try {
    storage?.setItem(UNITS_STORAGE_KEY, JSON.stringify(units))
  } catch {
    // Storage full or blocked (private mode): preferences last for this visit only.
  }
}
