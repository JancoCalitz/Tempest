/**
 * Significant Hail Parameter (SHIP), as defined by NOAA's Storm Prediction
 * Center (SPC 2014; Johnson and Sugden 2014), following the SHARPpy
 * implementation that SPC checked (sharppy/sharptab/params.py, ship()):
 *
 *   SHIP = −(MUCAPE × MR × LR75 × T500 × SHR06) / 42 000 000
 *   SHR06 limited to 7–27 m/s, MR to 11–13.6 g/kg, T500 capped at −5.5 °C;
 *   × MUCAPE/1300 below 1300 J/kg, × LR75/5.8 below 5.8 °C/km,
 *   × FZL/2400 below 2400 m.
 *
 * SPC reads values above 1 as an environment favourable for significant hail
 * (5 cm or larger) and above 4 as very high. It describes the environment,
 * not whether storms form, and it is not a hail-size forecast. It was
 * developed from US hail reports.
 *
 * Tempest computes it from forecast model levels, not a full sounding:
 * - CAPE is the model's CAPE as Open-Meteo reports it, which does not say
 *   which parcel it lifts; SPC uses the most-unstable parcel.
 * - The parcel's mixing ratio is the highest of the surface and the pressure
 *   levels within 300 hPa above it.
 * - 0–6 km shear is the vector difference between the 10 m wind and the wind
 *   interpolated to 6 km above ground from the pressure levels.
 * Any missing input gives no value, never zero.
 */

export const SHIP_FAVOURABLE = 1
export const SHIP_VERY_HIGH = 4

/** Pressure levels used for winds, moisture and heights. */
export const HAIL_LEVELS = [850, 700, 500, 400, 300] as const
export type HailLevel = (typeof HAIL_LEVELS)[number]

/**
 * Open-Meteo hourly variables the calculation needs (winds in m/s). Only what
 * is used: dew points low down for the parcel, 700 and 500 hPa for the lapse
 * rate, and winds and heights high enough to bracket 6 km above any ground.
 * Fewer variables keep the request cheap: Open-Meteo counts every ten as a call.
 */
export const HAIL_HOURLY_VARIABLES = [
  'cape',
  'freezing_level_height',
  'surface_pressure',
  'dew_point_2m',
  'wind_speed_10m',
  'wind_direction_10m',
  'dew_point_850hPa',
  'dew_point_700hPa',
  'temperature_700hPa',
  'temperature_500hPa',
  ...([700, 500, 400, 300] as const).flatMap((p) => [
    `geopotential_height_${p}hPa`,
    `wind_speed_${p}hPa`,
    `wind_direction_${p}hPa`,
  ]),
]

/** One hour's inputs; null where the provider had no value. */
export interface HailInputs {
  /** Ground height of the model point, m above sea level. */
  elevation: number | null
  cape: number | null
  freezingLevel: number | null
  surfacePressure: number | null
  dewPoint2m: number | null
  wind10m: { speed: number | null; direction: number | null }
  levels: Record<
    HailLevel,
    { temperature: number | null; dewPoint: number | null; height: number | null; speed: number | null; direction: number | null }
  >
}

export interface HailEstimate {
  ship: number
  /** The ingredients after SPC's limits, for showing why. */
  cape: number
  mixingRatio: number
  lapseRate: number
  temp500: number
  shear: number
  freezingLevel: number
}

/** Mixing ratio (g/kg) of air with dew point `dewC` at pressure `p` hPa (Bolton 1980). */
export function mixingRatio(p: number, dewC: number): number {
  const e = 6.112 * Math.exp((17.67 * dewC) / (dewC + 243.5))
  return (621.97 * e) / (p - e)
}

/** Wind components (m/s) from speed and the direction it blows from. */
export function windVector(speed: number, fromDeg: number): [number, number] {
  const r = (fromDeg * Math.PI) / 180
  return [-speed * Math.sin(r), -speed * Math.cos(r)]
}

const known = (...v: (number | null)[]): boolean => v.every((x) => x !== null && Number.isFinite(x))

/** SHIP and its limited ingredients for one hour; null when any input is missing. */
export function hailEstimate(x: HailInputs): HailEstimate | null {
  const l700 = x.levels[700]
  const l500 = x.levels[500]
  if (
    !known(x.elevation, x.cape, x.freezingLevel, x.surfacePressure, x.dewPoint2m, x.wind10m.speed, x.wind10m.direction) ||
    !known(l700.temperature, l700.height, l500.temperature, l500.height)
  ) {
    return null
  }
  const elevation = x.elevation!
  const surfaceP = x.surfacePressure!

  // Parcel moisture: the moistest of the surface and the levels within 300 hPa above it.
  let mr = mixingRatio(surfaceP, x.dewPoint2m!)
  for (const p of HAIL_LEVELS) {
    const l = x.levels[p]
    if (p < surfaceP && surfaceP - p <= 300 && known(l.dewPoint)) mr = Math.max(mr, mixingRatio(p, l.dewPoint!))
  }

  const lapseRate = (l700.temperature! - l500.temperature!) / ((l500.height! - l700.height!) / 1000)

  // Wind at 6 km above ground, linear in height between the levels that bracket it.
  const target = elevation + 6000
  const points = HAIL_LEVELS.flatMap((p) => {
    const l = x.levels[p]
    if (!known(l.height, l.speed, l.direction) || l.height! <= elevation) return []
    return [{ h: l.height!, v: windVector(l.speed!, l.direction!) }]
  }).sort((a, b) => a.h - b.h)
  const below = points.filter((q) => q.h <= target).at(-1)
  const above = points.find((q) => q.h >= target)
  if (!below || !above) return null
  const f = above.h === below.h ? 0 : (target - below.h) / (above.h - below.h)
  const top = [below.v[0] + f * (above.v[0] - below.v[0]), below.v[1] + f * (above.v[1] - below.v[1])]
  const bottom = windVector(x.wind10m.speed!, x.wind10m.direction!)
  const shearRaw = Math.hypot(top[0] - bottom[0], top[1] - bottom[1])

  const cape = Math.max(0, x.cape!)
  const shear = Math.min(27, Math.max(7, shearRaw))
  const mixing = Math.min(13.6, Math.max(11, mr))
  const temp500 = Math.min(-5.5, l500.temperature!)
  const freezingLevel = x.freezingLevel!

  // Air that does not cool with height (an inversion) gives no hail environment;
  // without this the two negative factors below would multiply to a positive value.
  if (lapseRate <= 0) return { ship: 0, cape, mixingRatio: mixing, lapseRate, temp500, shear, freezingLevel }
  let ship = (-1 * (cape * mixing * lapseRate * temp500 * shear)) / 42_000_000
  if (cape < 1300) ship *= cape / 1300
  if (lapseRate < 5.8) ship *= lapseRate / 5.8
  if (freezingLevel < 2400) ship *= freezingLevel / 2400
  return { ship: Math.max(0, ship), cape, mixingRatio: mixing, lapseRate, temp500, shear, freezingLevel }
}
