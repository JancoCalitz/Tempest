import type { GeoBounds, GridCell, GridField } from '../../types/weather'
import { NO_DATA_COLOR } from './layerCatalog'
import type { GridLayer } from './layerTypes'
import { bandIndex } from './scale'

/** What the globe draws for the active layer at one valid time. */
export interface GlobeOverlay {
  cells: GridCell[]
  /** CSS colour per cell; null leaves the cell unfilled (a value, e.g. dry). */
  colors: (string | null)[]
  opacity: number
  /** Coverage outline: nothing is drawn outside it. */
  bounds: GeoBounds
}

export function buildOverlay(layer: GridLayer, field: GridField, timeIndex: number, opacity: number): GlobeOverlay {
  const values = field.values[layer.variable][timeIndex] ?? []
  const colors = field.cells.map((_, i) => {
    const band = bandIndex(layer.scale, values[i] ?? null)
    // Missing data gets its own fill so it can't pass for a low value.
    return band < 0 ? NO_DATA_COLOR : layer.scale[band].color
  })
  return { cells: field.cells, colors, opacity, bounds: field.bounds }
}

export interface GridSample {
  cell: GridCell
  /** null where the provider had no value. */
  value: number | null
}

/** The grid sample for the cell containing a point; null outside the grid. */
export function sampleAt(field: GridField, layer: GridLayer, timeIndex: number, lat: number, lon: number): GridSample | null {
  let best = -1
  let bestDistance = Infinity
  field.cells.forEach((c, i) => {
    const dLon = Math.abs((((lon - c.lon) % 360) + 540) % 360 - 180)
    const d = Math.hypot(lat - c.lat, dLon * Math.cos((lat * Math.PI) / 180))
    if (d < bestDistance) {
      bestDistance = d
      best = i
    }
  })
  // Outside the grid there is no value, not a nearest-edge guess.
  if (best < 0 || bestDistance > field.spacing) return null
  return { cell: field.cells[best], value: field.values[layer.variable][timeIndex]?.[best] ?? null }
}
