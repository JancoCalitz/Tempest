// The single place where weather values are converted and formatted.
// Inputs are always canonical metric (°C, km/h, mm, hPa); null means no data.

export type TemperatureUnit = 'c' | 'f'
export type WindUnit = 'kmh' | 'ms' | 'mph' | 'kn'
export type PrecipitationUnit = 'mm' | 'in'
export type ClockFormat = '24h' | '12h'

export interface UnitPreferences {
  temperature: TemperatureUnit
  wind: WindUnit
  precipitation: PrecipitationUnit
  clock: ClockFormat
}

export const METRIC: UnitPreferences = { temperature: 'c', wind: 'kmh', precipitation: 'mm', clock: '24h' }
export const IMPERIAL: UnitPreferences = { temperature: 'f', wind: 'mph', precipitation: 'in', clock: '12h' }

export const UNIT_LABELS = {
  temperature: { c: '°C', f: '°F' },
  wind: { kmh: 'km/h', ms: 'm/s', mph: 'mph', kn: 'kn' },
  precipitation: { mm: 'mm', in: 'in' },
  clock: { '24h': '24-hour', '12h': '12-hour' },
} as const

/** Shown wherever a value is missing. Never render a missing value as 0. */
export const NO_DATA = '—'

export function convertTemperature(celsius: number, unit: TemperatureUnit): number {
  return unit === 'f' ? (celsius * 9) / 5 + 32 : celsius
}

export function convertWind(kmh: number, unit: WindUnit): number {
  switch (unit) {
    case 'ms':
      return kmh / 3.6
    case 'mph':
      return kmh / 1.609344
    case 'kn':
      return kmh / 1.852
    default:
      return kmh
  }
}

export function convertPrecipitation(mm: number, unit: PrecipitationUnit): number {
  return unit === 'in' ? mm / 25.4 : mm
}

function round(value: number, digits: number): string {
  const fixed = value.toFixed(digits)
  // Avoid "-0".
  return Number(fixed) === 0 ? (0).toFixed(digits) : fixed
}

export function formatTemperature(celsius: number | null, unit: TemperatureUnit, withUnit = true): string {
  if (celsius === null) return NO_DATA
  const v = round(convertTemperature(celsius, unit), 0)
  return withUnit ? `${v} ${UNIT_LABELS.temperature[unit]}` : `${v}°`
}

export function formatWind(kmh: number | null, unit: WindUnit, withUnit = true): string {
  if (kmh === null) return NO_DATA
  const v = round(convertWind(kmh, unit), unit === 'ms' ? 1 : 0)
  return withUnit ? `${v} ${UNIT_LABELS.wind[unit]}` : v
}

export function formatPrecipitation(mm: number | null, unit: PrecipitationUnit, withUnit = true): string {
  if (mm === null) return NO_DATA
  const v = round(convertPrecipitation(mm, unit), unit === 'in' ? 2 : 1)
  return withUnit ? `${v} ${UNIT_LABELS.precipitation[unit]}` : v
}

export function formatPercent(value: number | null): string {
  return value === null ? NO_DATA : `${round(value, 0)}%`
}

export function formatPressure(hPa: number | null): string {
  return hPa === null ? NO_DATA : `${round(hPa, 0)} hPa`
}

/** UV index is unitless; one decimal is spurious precision. */
export function formatUv(value: number | null): string {
  return value === null ? NO_DATA : round(value, 0)
}

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']

/** Meteorological direction the wind blows FROM, as a 16-point compass label. */
export function compassPoint(degrees: number | null): string {
  if (degrees === null) return NO_DATA
  const index = Math.round((((degrees % 360) + 360) % 360) / 22.5) % 16
  return COMPASS[index]
}

/**
 * Visibility in km, or miles when the user has chosen imperial precipitation
 * (there is no separate distance preference). Above 10 km/6 mi the exact
 * figure adds little, so it is shown as "over".
 */
export function formatVisibility(metres: number | null, units: UnitPreferences): string {
  if (metres === null) return NO_DATA
  if (units.precipitation === 'in') {
    const miles = metres / 1609.344
    return miles >= 6 ? 'Over 6 mi' : `${round(miles, miles < 1 ? 1 : 0)} mi`
  }
  const km = metres / 1000
  return km >= 10 ? 'Over 10 km' : `${round(km, km < 1 ? 1 : 0)} km`
}

/** Wave-height unit: feet when the user has chosen imperial precipitation (no separate length preference). */
export function waveUnit(units: UnitPreferences): 'm' | 'ft' {
  return units.precipitation === 'in' ? 'ft' : 'm'
}

export function convertWaveHeight(metres: number, units: UnitPreferences): number {
  return waveUnit(units) === 'ft' ? metres / 0.3048 : metres
}

/** "1.5 m" or "4.9 ft". */
export function formatWaveHeight(metres: number | null, units: UnitPreferences): string {
  if (metres === null) return NO_DATA
  return `${round(convertWaveHeight(metres, units), 1)} ${waveUnit(units)}`
}

/** "13 h 47 min" from seconds. */
export function formatDuration(seconds: number | null): string {
  if (seconds === null || seconds < 0) return NO_DATA
  const minutes = Math.round(seconds / 60)
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}
