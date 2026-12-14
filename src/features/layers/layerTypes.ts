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

/** Variables sampled on the forecast grid. */
export type GridVariable = 'temperature' | 'precipitation' | 'cloudCover'

/** How a value is converted and formatted for the user's units. */
export type Quantity = 'temperature' | 'precipitation' | 'percent'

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
  scale: ScaleBand[]
  source: LayerSource
}

/** A layer that is planned but has no connected data source. */
export interface PlannedLayer extends LayerBase {
  status: 'planned'
  reason: string
}

export type LayerDefinition = GridLayer | PlannedLayer
