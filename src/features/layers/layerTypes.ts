import type { GridVariable } from '../../types/weather'

export type { GridVariable }

/**
 * Layer contract. Every layer states what kind of data it is, where it comes
 * from and what it covers, so the UI can label it honestly. Observations,
 * nowcasts and model forecasts are never interchangeable.
 */

export type DataKind = 'observation' | 'nowcast' | 'model-forecast'

export const DATA_KIND_LABEL: Record<DataKind, string> = {
  observation: 'Observed',
  nowcast: 'Nowcast',
  'model-forecast': 'Model forecast',
}


/** How a value is converted and formatted for the user's units. */
/** 'index' is a unitless index such as the hail parameter. */
export type Quantity = 'temperature' | 'precipitation' | 'precipitationRate' | 'percent' | 'index'

/**
 * One band of a stepped colour scale, in the provider's units (°C, mm, %).
 * `min` is inclusive and `max` exclusive; null means unbounded.
 * `color: null` means the band is deliberately left unfilled (for example no
 * precipitation) — that is a value, and different from missing data.
 */
export interface ScaleBand {
  min: number | null
  max: number | null
  color: string | null
}

export interface LayerSource {
  provider: string
  url: string
  licence: string
}

interface LayerBase {
  id: string
  name: string
  kind: DataKind
}

/** A layer backed by real data on the regional forecast grid. */
export interface GridLayer extends LayerBase {
  status: 'available'
  variable: GridVariable
  quantity: Quantity
  /** What a single value means, e.g. the accumulation period. */
  valueNote: string
  /** What the value does not mean, for derived indices that are easy to over-read. */
  caveat?: string
  scale: ScaleBand[]
  source: LayerSource
}

/**
 * A layer of ready-made image tiles from an imagery provider: observed frames
 * (and, for rain, nowcast frames) stepped through on the timeline.
 */
export interface ImageLayer extends LayerBase {
  status: 'imagery'
  product: 'rain' | 'satellite'
  /** What the image shows and how it was made. */
  valueNote: string
  /** Colour key, when the colours encode values; satellite pictures have none. */
  scale: ScaleBand[] | null
  /** Named ranges for a short key on the globe; each covers whole bands of the scale. */
  groups?: { label: string; min: number | null; max: number | null }[]
  quantity: Quantity | null
  source: LayerSource
}

/** A layer that is planned but has no connected data source. */
export interface PlannedLayer extends LayerBase {
  status: 'planned'
  reason: string
}

export type LayerDefinition = GridLayer | ImageLayer | PlannedLayer
