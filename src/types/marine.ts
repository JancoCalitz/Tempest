// Sea conditions for one place: Open-Meteo's marine model for waves, swell,
// currents, sea temperature and sea level, and its weather model for the
// wind over the nearest sea cell. Canonical units: m, s, °, km/h, °C.
// null means the provider had no value, never zero or calm.

import type { DataSource } from './weather'

export interface MarineHour {
  time: Date
  /** Significant height of all waves (wind sea and swell), m. */
  waveHeight: number | null
  /** Direction the waves come from, °. */
  waveDirection: number | null
  /** Mean period of all waves, s. */
  wavePeriod: number | null
  swellHeight: number | null
  swellDirection: number | null
  swellPeriod: number | null
  /** Height of the locally wind-driven waves, m. */
  windWaveHeight: number | null
  seaTemperature: number | null
  /** Sea level relative to mean sea level, m: tides plus surge, approximate. */
  seaLevel: number | null
  /** Surface current, km/h, and the direction it flows towards, °. */
  currentSpeed: number | null
  currentDirection: number | null
  /** Mean wind 10 m above the sea, km/h, from the direction given. */
  wind: number | null
  gusts: number | null
  windDirection: number | null
  /** m */
  visibility: number | null
  weatherCode: number | null
}

/**
 * Waves at one open-sea point around the chosen spot, aligned with
 * MarineForecast.hours. A boat goes out past the coastal cell, where a bay or
 * headland can make the sea look calmer than it is offshore.
 */
export interface OffshoreSample {
  /** Ring distance from the chosen point, km. */
  ringKm: number
  /** Compass bearing from the chosen point, °. */
  bearing: number
  point: { lat: number; lon: number }
  waveHeight: (number | null)[]
  wavePeriod: (number | null)[]
  waveDirection: (number | null)[]
}

export interface MarineForecast {
  /** Grid cell the marine model used, or null when it has no sea here. */
  seaPoint: { lat: number; lon: number } | null
  /** Sea cell the weather model used for the wind. */
  windPoint: { lat: number; lon: number }
  /** Distance from the chosen point to the marine cell, km. */
  distanceKm: number | null
  hours: MarineHour[]
  /** Sea points on rings around the chosen spot; land points are left out. */
  offshore: OffshoreSample[]
  source: DataSource
}

/** One hour of the second opinion; null means the model had no value. */
export interface SecondOpinionHour {
  time: Date
  /** km/h, from the direction given. */
  wind: number | null
  gusts: number | null
  windDirection: number | null
  /** Significant wave height, m; mean period, s; direction waves come from, °. */
  waveHeight: number | null
  wavePeriod: number | null
  waveDirection: number | null
}

/**
 * NOAA's GFS weather model and its GFS-Wave (WAVEWATCH III) sea model at the
 * nearest sea cells: the models behind free forecasts such as Windfinder's,
 * shown beside Tempest's own numbers. Not used to check the user's limits.
 */
export interface SecondOpinion {
  windPoint: { lat: number; lon: number } | null
  wavePoint: { lat: number; lon: number } | null
  hours: SecondOpinionHour[]
  source: DataSource
}
