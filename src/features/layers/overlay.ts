import type { GeoBounds, GridCell, GridField } from '../../types/weather'
import type { GridLayer } from './layerTypes'
import { renderRaster, type Raster } from './raster'

/** What the globe draws for the active layer at one valid time. */
export interface GlobeOverlay {
  /** Smoothed image of the layer covering bounds, opacity already applied. */
  raster: Raster
  opacity: number
  /** Coverage outline: nothing is drawn outside it. */
  bounds: GeoBounds
}

export function buildOverlay(layer: GridLayer, field: GridField, timeIndex: number, opacity: number): GlobeOverlay {
  const values = field.values[layer.variable]?.[timeIndex] ?? []
  return { raster: renderRaster(field, values, layer.scale, opacity), opacity, bounds: field.bounds }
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
  return { cell: field.cells[best], value: field.values[layer.variable]?.[timeIndex]?.[best] ?? null }
}
