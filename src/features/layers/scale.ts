import type { UnitPreferences } from '../../utils/units'
import { UNIT_LABELS, convertPrecipitation, convertTemperature } from '../../utils/units'
import type { Quantity, ScaleBand } from './layerTypes'

/** Index of the band containing `value`, or -1 for missing data. */
export function bandIndex(scale: ScaleBand[], value: number | null): number {
  if (value === null || !Number.isFinite(value)) return -1
  return scale.findIndex((b) => (b.min === null || value >= b.min) && (b.max === null || value < b.max))
}

/** Converts a band edge (provider units) to the user's units, rounded for a legend. */
export function formatEdge(quantity: Quantity, value: number, units: UnitPreferences): string {
  switch (quantity) {
    case 'temperature':
      return String(Math.round(convertTemperature(value, units.temperature)))
    case 'precipitation': {
      const v = convertPrecipitation(value, units.precipitation)
      // Inches get one significant figure so 0.1 mm reads 0.004, not 0.00.
      return units.precipitation === 'in' ? String(Number(v.toPrecision(1))) : String(v)
    }
    case 'precipitationRate': {
      const v = convertPrecipitation(value, units.precipitation)
      return units.precipitation === 'in' ? String(Number(v.toPrecision(1))) : String(v)
    }
    case 'percent':
    case 'index':
      return String(value)
  }
}

export function quantityUnit(quantity: Quantity, units: UnitPreferences): string {
  switch (quantity) {
    case 'temperature':
      return UNIT_LABELS.temperature[units.temperature]
    case 'precipitation':
      return UNIT_LABELS.precipitation[units.precipitation]
    case 'precipitationRate':
      return `${UNIT_LABELS.precipitation[units.precipitation]}/h`
    case 'percent':
      return '%'
    case 'index':
      return ''
  }
}

/** Legend text for a band, e.g. "15 to 25 °C", "Below −35 °C", "35 °C and above". */
export function bandLabel(band: ScaleBand, quantity: Quantity, units: UnitPreferences): string {
  const unit = quantityUnit(quantity, units)
  const suffix = unit === '' ? '' : unit === '%' ? unit : ` ${unit}`
  const edge = (v: number) => formatEdge(quantity, v, units).replace('-', '−')
  if (band.min === null && band.max !== null) return `Below ${edge(band.max)}${suffix}`
  if (band.max === null && band.min !== null) return `${edge(band.min)}${suffix} and above`
  if (band.min !== null && band.max !== null) return `${edge(band.min)} to ${edge(band.max)}${suffix}`
  return 'Any value'
}
