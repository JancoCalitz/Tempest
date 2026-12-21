// Application-level weather types. Provider responses are converted into
// these shapes by adapters in src/services; components never see raw JSON.
//
// Canonical units: °C, km/h, mm, hPa, %. Conversion happens only at display
// time (src/utils/units.ts). A `null` value means "no data", never zero.

import type { HailEstimate } from '../utils/hail'

/** A location the user chose — from search or by clicking the globe. */
export interface Place {
  lat: number
  lon: number
  /** Place name from geocoding; absent for a point picked on the globe. */
  name?: string
  /** First-level region (state / province). */
  region?: string
  country?: string
  countryCode?: string
  /** IANA timezone, when known from geocoding. */
  timezone?: string
  /** Where the place came from: a search result, a point on the globe or the device's own position. */
  origin: 'search' | 'globe' | 'device'
  /** How exact a search result is, when finer than a town: sets how close the globe comes. */
  detail?: 'suburb' | 'address'
}

/** Where a dataset came from and when Tempest fetched it. */
export interface DataSource {
  provider: 'Open-Meteo'
  /** Human-facing page for attribution links. */
  url: string
  retrievedAt: Date
}

export interface CurrentConditions {
  /** Valid time of the values (start of the provider's 15-minute interval). */
  time: Date
  temperature: number | null
  apparentTemperature: number | null
  humidity: number | null
  precipitation: number | null
  weatherCode: number | null
  cloudCover: number | null
  pressure: number | null
  windSpeed: number | null
  windDirection: number | null
  windGusts: number | null
  isDay: boolean | null
}

export interface HourlyPoint {
  time: Date
  temperature: number | null
  precipitationProbability: number | null
  precipitation: number | null
  weatherCode: number | null
  windSpeed: number | null
  windDirection: number | null
  windGusts: number | null
  apparentTemperature: number | null
  humidity: number | null
  dewPoint: number | null
  cloudCover: number | null
  uvIndex: number | null
  /** Metres. */
  visibility: number | null
  /** Convective available potential energy, J/kg: instability, not a storm forecast. */
  cape: number | null
}

export interface DailyPoint {
  /** Midnight at the start of the day, in the forecast location's timezone. */
  date: Date
  weatherCode: number | null
  temperatureMax: number | null
  temperatureMin: number | null
  precipitationSum: number | null
  precipitationProbabilityMax: number | null
  windSpeedMax: number | null
  windGustsMax: number | null
  sunrise: Date | null
  sunset: Date | null
  uvIndexMax: number | null
  /** Degrees the wind mostly blows from over the day. */
  windDirectionDominant: number | null
  /** Hours with measurable precipitation. */
  precipitationHours: number | null
  /** Seconds between sunrise and sunset. */
  daylightDuration: number | null
}

export interface Forecast {
  /** The model grid cell the provider used, which can differ slightly from the request. */
  gridLat: number
  gridLon: number
  /** Elevation (m) used for the forecast; null when unknown. */
  elevation: number | null
  /** IANA timezone of the location, e.g. "Africa/Johannesburg". */
  timezone: string
  /** Short label such as "SAST" or "GMT+2". */
  timezoneAbbreviation: string
  current: CurrentConditions
  hourly: HourlyPoint[]
  daily: DailyPoint[]
  source: DataSource
}

/** Variables sampled on the regional forecast grid. */
export type GridVariable = 'temperature' | 'precipitation' | 'cloudCover' | 'hail'

/** One grid sample: its requested point and the cell it stands for. */
export interface GridCell {
  lat: number
  lon: number
  west: number
  south: number
  east: number
  north: number
}

export interface GeoBounds {
  west: number
  south: number
  east: number
  north: number
}

/**
 * Model forecast sampled on a regular latitude/longitude grid. Each value is
 * the provider's forecast for the cell's centre point, not an area average.
 */
export interface GridField {
  /** Snapped centre the grid was built around (cache identity). */
  centre: { lat: number; lon: number }
  /** Degrees between neighbouring samples. */
  spacing: number
  bounds: GeoBounds
  cells: GridCell[]
  /** Valid times, hourly, starting at the current hour. */
  times: Date[]
  /**
   * values[variable][timeIndex][cellIndex]; null where the provider had no value.
   * A field holds the variables its request asked for (the hail index comes separately).
   */
  values: Partial<Record<GridVariable, (number | null)[][]>>
  source: DataSource
}

/** Hourly Significant Hail Parameter for one place (see utils/hail). */
export interface HailForecast {
  times: Date[]
  /** One per time; null where an ingredient was missing (never zero). */
  estimates: (HailEstimate | null)[]
  source: DataSource
}
