import type { GridPoint } from '../../types/history'
import type { MonthlyNormal } from './climate'
import { browserStorage } from '../../utils/storage'

// 1991–2020 normals are costly to compute (30 years of daily data, about 800
// Open-Meteo calls), so each place's result is kept in this browser, keyed
// like saved places (to 0.01°).
// They describe a fixed past period, so they never go stale.
export const NORMALS_STORAGE_KEY = 'tempest.normals.v1'
const MAX_CELLS = 24

export interface StoredNormals {
  /** ERA5 cell the provider chose for the place. */
  grid: GridPoint
  normals: MonthlyNormal[]
  /** The request that produced them. */
  url: string
  savedAt: string
}

export function cellKey(cell: { lat: number; lon: number }): string {
  return `${cell.lat.toFixed(2)},${cell.lon.toFixed(2)}`
}

const finiteOrNull = (v: unknown): v is number | null => v === null || (typeof v === 'number' && Number.isFinite(v))

function valid(raw: unknown): raw is StoredNormals {
  if (typeof raw !== 'object' || raw === null) return false
  const r = raw as Record<string, unknown>
  const g = r.grid as Record<string, unknown> | null
  return (
    typeof r.url === 'string' &&
    typeof r.savedAt === 'string' &&
    typeof g === 'object' &&
    g !== null &&
    typeof g.lat === 'number' &&
    typeof g.lon === 'number' &&
    finiteOrNull(g.elevation) &&
    Array.isArray(r.normals) &&
    r.normals.length === 12 &&
    r.normals.every((n: unknown, i: number) => {
      const m = n as Record<string, unknown>
      return (
        typeof m === 'object' &&
        m !== null &&
        m.month === i + 1 &&
        finiteOrNull(m.temperature) &&
        finiteOrNull(m.precipitation) &&
        typeof m.temperatureYears === 'number' &&
        typeof m.precipitationYears === 'number'
      )
    })
  )
}

function readAll(storage: Pick<Storage, 'getItem'> | undefined): Record<string, StoredNormals> {
  try {
    const raw: unknown = JSON.parse(storage?.getItem(NORMALS_STORAGE_KEY) ?? '{}')
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
    return Object.fromEntries(Object.entries(raw).filter(([, v]) => valid(v))) as Record<string, StoredNormals>
  } catch {
    return {}
  }
}

/** Normals saved for this place, or null. Malformed entries are ignored. */
export function loadNormals(
  cell: { lat: number; lon: number },
  storage: Pick<Storage, 'getItem'> | undefined = browserStorage(),
): StoredNormals | null {
  return readAll(storage)[cellKey(cell)] ?? null
}

export function saveNormals(
  cell: { lat: number; lon: number },
  entry: StoredNormals,
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = browserStorage(),
) {
  const all = readAll(storage)
  all[cellKey(cell)] = entry
  // Keep the most recently saved cells.
  const kept = Object.entries(all)
    .sort(([, a], [, b]) => b.savedAt.localeCompare(a.savedAt))
    .slice(0, MAX_CELLS)
  try {
    storage?.setItem(NORMALS_STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)))
  } catch {
    // Storage full or blocked: the normals last for this visit only.
  }
}
