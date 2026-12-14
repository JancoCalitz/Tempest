import type { DataSource } from './weather'

/** A grid cell a dataset was read from. */
export interface GridPoint {
  lat: number
  lon: number
  /** Metres; null when the provider does not know it. */
  elevation: number | null
}

/** Daily ERA5 reanalysis values for one grid cell. Missing days stay null. */
export interface DailyHistory {
  grid: GridPoint
  timezone: string
  /** Local calendar dates, "YYYY-MM-DD". */
  dates: string[]
  /** Daily mean 2 m temperature, °C. */
  temperatureMean: (number | null)[]
  /** Daily precipitation total, mm. */
  precipitation: (number | null)[]
  source: DataSource
  /** The exact request, so the numbers can be reproduced. */
  url: string
}

/** Archived forecasts and the reanalysis they are checked against, on one hourly axis. */
export interface VerificationData {
  forecastGrid: GridPoint
  referenceGrid: GridPoint
  timezone: string
  times: Date[]
  /** forecasts[n - 1][i]: temperature forecast issued n × 24 h before times[i], °C. */
  forecasts: (number | null)[][]
  /** ERA5 temperature at times[i], °C. */
  reference: (number | null)[]
  urls: { forecasts: string; reference: string }
  source: DataSource
}
