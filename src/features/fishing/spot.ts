import { candidateSources, sawsAlertsAt, type SawsCopy } from '../../services/warnings'
import type { MarineForecast } from '../../types/marine'
import type { OfficialAlert } from '../../types/warnings'
import type { Forecast, Place } from '../../types/weather'
import { checkHour, openSea, type FishingLimits, type HourCheck } from './fishingRules'

type Point = { lat: number; lon: number }

/** Whether SAWS warns for the place or its sea point (marine areas reach offshore). */
export function sawsCovers(place: Place, seaPoint: Point | null): boolean {
  return candidateSources(place).includes('saws') || (seaPoint !== null && candidateSources(seaPoint).includes('saws'))
}

/** SAWS warnings covering the place or its sea point, each listed once. */
export function spotAlerts(copy: SawsCopy, place: Point, seaPoint: Point | null): OfficialAlert[] {
  const byId = new Map<string, OfficialAlert>()
  for (const p of seaPoint ? [place, seaPoint] : [place]) {
    for (const a of sawsAlertsAt(copy, p.lat, p.lon)) byId.set(a.id, a)
  }
  return [...byId.values()]
}

/** Every forecast hour from the current one on, checked against the limits. */
export function spotChecks(
  marine: MarineForecast,
  daily: Forecast['daily'],
  limits: FishingLimits,
  alerts: OfficialAlert[],
  now: Date,
): HourCheck[] {
  return marine.hours.flatMap((h, i) =>
    h.time.getTime() > now.getTime() - 3_600_000
      ? [checkHour(h, limits, daily, alerts, openSea(marine.offshore, i, limits.rangeKm))]
      : [],
  )
}
