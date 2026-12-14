import type { GridField } from '../../types/weather'
import { NO_DATA_COLOR } from './layerCatalog'
import type { ScaleBand } from './layerTypes'
import { bandIndex } from './scale'

/**
 * Turns the regional forecast grid into a smooth image for the globe.
 *
 * The data are point forecasts 1° apart; between them the image is
 * interpolated, so the shapes between grid points are estimates, not detail
 * the model provided. The layer label says so. What stays exact:
 * - colours are the legend's bands, so a reading never depends on a shade;
 *   only a narrow strip at each band edge is blended, for soft contours, and
 *   the lightest band fades in from its edge with a dry/clear area;
 * - "no fill" bands (dry, mostly clear) stay transparent;
 * - where the nearest grid point has no value the image shows "no data",
 *   never an estimate from its neighbours.
 */

/** Image pixels per degree of latitude/longitude. */
export const PIXELS_PER_DEGREE = 24

/** Share of a band's width, either side of an edge, over which two bands blend. */
const FEATHER = 0.2

/** Opacity, relative to full, of a colour right at its edge with a "no fill" band. */
const EDGE_ALPHA = 0.35

export interface Raster {
  width: number
  height: number
  /** RGBA, row 0 at the north edge, not premultiplied. */
  data: Uint8ClampedArray
}

type Rgb = [number, number, number]

function rgb(css: string): Rgb {
  const h = css.replace('#', '')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

/** Band colours parsed once; a "no fill" band borrows a neighbour's colour at alpha 0 (no dark fringe when filtered). */
function palette(scale: ScaleBand[]): { color: Rgb; filled: boolean }[] {
  return scale.map((b, i) => {
    if (b.color) return { color: rgb(b.color), filled: true }
    const near = scale[i + 1]?.color ?? scale[i - 1]?.color ?? '#000000'
    return { color: rgb(near), filled: false }
  })
}

function bandWidth(scale: ScaleBand[], i: number): number {
  const b = scale[i]
  if (b.min !== null && b.max !== null) return b.max - b.min
  // Open-ended bands take their neighbour's width.
  const n = b.min === null ? scale[i + 1] : scale[i - 1]
  return n && n.min !== null && n.max !== null ? n.max - n.min : 1
}

/** Colour for a value: the band's own colour, blended with its neighbour only within FEATHER of an edge. */
function colourAt(scale: ScaleBand[], pal: ReturnType<typeof palette>, v: number, out: number[]): void {
  const i = bandIndex(scale, v)
  const own = pal[i]
  out[0] = own.color[0]
  out[1] = own.color[1]
  out[2] = own.color[2]
  // "No fill" stays clear right up to its edge: a dry value is never tinted.
  if (!own.filled) {
    out[3] = 0
    return
  }
  out[3] = 1
  const { min, max } = scale[i]
  const width = bandWidth(scale, i)

  // Next to a "no fill" band the colour fades in over the lower half of the
  // band (from EDGE_ALPHA), so rain and cloud areas get soft edges.
  const lowerClear = min !== null && i > 0 && !pal[i - 1].filled
  const upperClear = max !== null && i < scale.length - 1 && !pal[i + 1].filled
  const fadeDistance = Math.min(
    lowerClear ? v - (min as number) : Infinity,
    upperClear ? (max as number) - v : Infinity,
  )
  if (fadeDistance < width / 2) out[3] = EDGE_ALPHA + ((1 - EDGE_ALPHA) * fadeDistance) / (width / 2)

  // Between two colours: mix them within FEATHER of the edge, fully opaque.
  const w = FEATHER * width
  let other = -1
  let weight = 1
  if (min !== null && v - min < w && i > 0 && pal[i - 1].filled) {
    other = i - 1
    weight = 0.5 + (0.5 * (v - min)) / w
  } else if (max !== null && max - v < w && i < scale.length - 1 && pal[i + 1].filled) {
    other = i + 1
    weight = 0.5 + (0.5 * (max - v)) / w
  }
  if (other >= 0) {
    const o = pal[other].color
    for (let c = 0; c < 3; c++) out[c] = own.color[c] * weight + o[c] * (1 - weight)
  }
}

/** Catmull-Rom weights for offset t in [0, 1]. */
function cubic(t: number): [number, number, number, number] {
  const t2 = t * t
  const t3 = t2 * t
  return [-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1, -1.5 * t3 + 2 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2]
}

/**
 * Smooth value at fractional grid position (row, col), or null where the
 * nearest grid point has no value. Bicubic where all 16 neighbours exist,
 * clamped to the four surrounding values so it never invents a peak or a
 * negative amount; otherwise a weighted average of the surrounding values.
 */
export function interpolate(
  values: (number | null)[],
  rows: number,
  cols: number,
  row: number,
  col: number,
): number | null {
  const r = Math.min(rows - 1, Math.max(0, row))
  const c = Math.min(cols - 1, Math.max(0, col))
  const at = (y: number, x: number) =>
    values[Math.min(rows - 1, Math.max(0, y)) * cols + Math.min(cols - 1, Math.max(0, x))] ?? null
  if (at(Math.round(r), Math.round(c)) === null) return null

  const r0 = Math.max(0, Math.min(rows - 2, Math.floor(r)))
  const c0 = Math.max(0, Math.min(cols - 2, Math.floor(c)))
  const ty = r - r0
  const tx = c - c0
  const corners = [at(r0, c0), at(r0, c0 + 1), at(r0 + 1, c0), at(r0 + 1, c0 + 1)]

  const wy = cubic(ty)
  const wx = cubic(tx)
  let sum = 0
  let complete = true
  for (let j = 0; j < 4 && complete; j++) {
    for (let i = 0; i < 4; i++) {
      const v = at(r0 - 1 + j, c0 - 1 + i)
      if (v === null) {
        complete = false
        break
      }
      sum += v * wy[j] * wx[i]
    }
  }
  const known = corners.filter((v): v is number => v !== null)
  if (complete) return Math.min(Math.max(...known), Math.max(Math.min(...known), sum))

  // Bilinear over the surrounding values that exist.
  const weights = [(1 - ty) * (1 - tx), (1 - ty) * tx, ty * (1 - tx), ty * tx]
  let total = 0
  let acc = 0
  corners.forEach((v, k) => {
    if (v === null) return
    acc += v * weights[k]
    total += weights[k]
  })
  return total > 0 ? acc / total : null
}

/** Renders one valid time of a grid layer as an RGBA image covering field.bounds. */
export function renderRaster(field: GridField, values: (number | null)[], scale: ScaleBand[], opacity: number): Raster {
  const { west, east, south, north } = field.bounds
  // Row-major, north row first: the first row is every cell at the first latitude.
  const firstLat = field.cells[0]?.lat ?? north
  const split = field.cells.findIndex((c) => c.lat !== firstLat)
  const cols = Math.max(1, split === -1 ? field.cells.length : split)
  const rows = Math.max(1, Math.ceil(field.cells.length / cols))
  const lonSpan = ((east - west + 360) % 360) || 360
  const latSpan = north - south
  const width = Math.max(1, Math.round(lonSpan * PIXELS_PER_DEGREE))
  const height = Math.max(1, Math.round(latSpan * PIXELS_PER_DEGREE))
  const data = new Uint8ClampedArray(width * height * 4)
  const pal = palette(scale)
  const noData = rgb(NO_DATA_COLOR)
  const half = field.spacing / 2
  const px = [0, 0, 0, 0]

  for (let y = 0; y < height; y++) {
    const lat = north - ((y + 0.5) / height) * latSpan
    const row = (firstLat - lat) / field.spacing
    for (let x = 0; x < width; x++) {
      const col = (((x + 0.5) / width) * lonSpan - half) / field.spacing
      const v = interpolate(values, rows, cols, row, col)
      const k = (y * width + x) * 4
      if (v === null) {
        data[k] = noData[0]
        data[k + 1] = noData[1]
        data[k + 2] = noData[2]
        data[k + 3] = Math.round(255 * opacity)
        continue
      }
      colourAt(scale, pal, v, px)
      data[k] = px[0]
      data[k + 1] = px[1]
      data[k + 2] = px[2]
      data[k + 3] = Math.round(255 * opacity * px[3])
    }
  }
  return { width, height, data }
}
