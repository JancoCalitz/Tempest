import type { HourlyPoint } from '../../types/weather'
import { formatPrecipitation, formatWind, type UnitPreferences } from '../../utils/units'

// Model signals: simple, stated rules applied to the Open-Meteo forecast.
// They are not warnings, levels or probabilities. Each rule uses a published
// definition, and the UI shows the rule next to the result.

/** Hours ahead the signals look at. */
export const SIGNAL_HOURS = 72

/** AMS Glossary of Meteorology: heavy rain is a rate above 7.6 mm per hour. */
export const HEAVY_RAIN_MM_PER_HOUR = 7.6
/** Beaufort force 8 (gale) starts at a mean wind of 34 knots. */
export const GALE_KMH = 34 * 1.852
/** WMO weather codes for thunderstorms; 96 and 99 add hail where a model forecasts it. */
export const THUNDERSTORM_CODES = [95, 96, 99]

export type SignalId = 'thunderstorm' | 'heavy-rain' | 'gale'

export interface ModelSignal {
  id: SignalId
  title: string
  /** The rule, in the user's units. */
  rule: string
  reference: { label: string; url: string }
  /** 'no-data' when the model gave no values for the hours checked. */
  status: 'met' | 'not-met' | 'no-data'
  /** Hours that meet the rule, in time order. */
  hours: Date[]
  /** Hours without a value, so a "not met" is read with that in mind. */
  missing: number
  /** Context in the user's units, e.g. "Strongest gust: 81 km/h". */
  detail: string | null
}

interface Rule {
  id: SignalId
  title: string
  rule: (u: UnitPreferences) => string
  reference: ModelSignal['reference']
  value: (h: HourlyPoint) => number | null
  meets: (v: number) => boolean
  detail: (hours: HourlyPoint[], u: UnitPreferences) => string | null
}

function max(values: (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null)
  return known.length ? Math.max(...known) : null
}

const RULES: Rule[] = [
  {
    id: 'thunderstorm',
    title: 'Thunderstorm in the model',
    rule: () => 'Hours whose forecast weather code is a thunderstorm (WMO codes 95, 96 or 99).',
    reference: { label: 'Open-Meteo weather codes', url: 'https://open-meteo.com/en/docs' },
    value: (h) => h.weatherCode,
    meets: (v) => THUNDERSTORM_CODES.includes(v),
    detail: (hours) => {
      const cape = max(hours.map((h) => h.cape))
      return cape === null ? null : `Highest CAPE (instability): ${Math.round(cape).toLocaleString('en-GB')} J/kg`
    },
  },
  {
    id: 'heavy-rain',
    title: 'Heavy rain rate',
    rule: (u) => `Hours with more than ${formatPrecipitation(HEAVY_RAIN_MM_PER_HOUR, u.precipitation)} of precipitation.`,
    reference: { label: 'AMS Glossary: rain', url: 'https://glossary.ametsoc.org/wiki/Rain' },
    value: (h) => h.precipitation,
    meets: (v) => v > HEAVY_RAIN_MM_PER_HOUR,
    detail: (hours, u) => {
      const top = max(hours.map((h) => h.precipitation))
      return top === null ? null : `Wettest hour: ${formatPrecipitation(top, u.precipitation)}`
    },
  },
  {
    id: 'gale',
    title: 'Gale-force wind',
    rule: (u) => `Hours with a mean wind of ${formatWind(GALE_KMH, u.wind)} or more (Beaufort force 8).`,
    reference: {
      label: 'Met Office: Beaufort scale',
      url: 'https://www.metoffice.gov.uk/weather/guides/coast-and-sea/beaufort-scale',
    },
    value: (h) => h.windSpeed,
    meets: (v) => v >= GALE_KMH,
    detail: (hours, u) => {
      const gust = max(hours.map((h) => h.windGusts))
      return gust === null ? null : `Strongest gust: ${formatWind(gust, u.wind)}`
    },
  },
]

/** Applies each rule to the given hours (normally the next SIGNAL_HOURS). */
export function modelSignals(hours: HourlyPoint[], units: UnitPreferences): ModelSignal[] {
  return RULES.map((r) => {
    const values = hours.map((h) => r.value(h))
    const missing = values.filter((v) => v === null).length
    const met = hours.filter((_, i) => values[i] !== null && r.meets(values[i] as number)).map((h) => h.time)
    return {
      id: r.id,
      title: r.title,
      rule: r.rule(units),
      reference: r.reference,
      status: met.length ? 'met' : missing === hours.length ? 'no-data' : 'not-met',
      hours: met,
      missing,
      detail: r.detail(hours, units),
    }
  })
}
