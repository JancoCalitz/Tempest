import type { DataSource } from './weather'

// Application types for the model comparison lab. Provider identifiers stay in
// the service; these describe what the UI needs to label each model honestly.

export type ModelId = 'ecmwf' | 'gfs' | 'icon' | 'ukmo' | 'arpege' | 'jma'

export interface ModelInfo {
  id: ModelId
  /** Short name used in charts and tables, e.g. "ECMWF IFS". */
  name: string
  /** Who runs it. */
  centre: string
  /** Horizontal grid spacing as published, e.g. "0.25° (about 25 km)". */
  grid: string
}

/** Hourly values per model, aligned with ModelForecast.times. Missing stays null. */
export interface ModelSeries {
  temperature: (number | null)[]
  precipitation: (number | null)[]
  windSpeed: (number | null)[]
}

/** Several deterministic models for one place, on one shared hourly time axis. */
export interface ModelForecast {
  gridLat: number
  gridLon: number
  timezone: string
  timezoneAbbreviation: string
  times: Date[]
  series: Record<ModelId, ModelSeries>
  source: DataSource
}

/** The latest run of one model, as the provider reports it. */
export interface ModelRun {
  model: ModelId
  /** Initialisation (reference) time of the run. */
  initialised: Date | null
  /** When that run became available from the provider. */
  available: Date | null
  /** Typical hours between runs. */
  updateHours: number | null
  /** Native output step in hours; finer values on the hourly axis are interpolated. */
  stepHours: number | null
  /** Last valid time the provider holds for this model. */
  dataEnd: Date | null
}
