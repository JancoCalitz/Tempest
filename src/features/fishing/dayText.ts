import { formatHour } from '../../utils/time'
import { UNIT_LABELS, formatWaveHeight, formatWind, waveUnit, type UnitPreferences } from '../../utils/units'
import type { DaySummary } from './daySummary'
import type { FishingLimits, HourStatus } from './fishingRules'

export const DAY_STATUS: Record<HourStatus, string> = {
  within: 'Within your limits',
  outside: 'Outside your limits',
  warning: 'SAWS marine warning',
  unknown: 'Cannot check',
}

/** "Wind 7–22 km/h · gusts to 27 · waves 1.4 m · high tide 19:00" */
export function dayLine(day: DaySummary, units: UnitPreferences, tz: string): string {
  // "6–22", or one number when the ends round to the same value.
  const span = (r: [number, number], show: (v: number) => string) =>
    show(r[0]) === show(r[1]) ? show(r[0]) : `${show(r[0])}–${show(r[1])}`
  const windNum = (v: number) => formatWind(v, units.wind, false)
  const waveNum = (v: number) => formatWaveHeight(v, units).split(' ')[0]
  return [
    day.wind ? `Wind ${span(day.wind, windNum)}\u00a0${UNIT_LABELS.wind[units.wind]}` : 'Wind not available',
    day.gustMax === null ? null : `gusts to ${windNum(day.gustMax)}`,
    day.waves ? `waves ${span(day.waves, waveNum)}\u00a0${waveUnit(units)}` : 'waves not available',
    day.firstHigh ? `high tide ${formatHour(day.firstHigh.time, tz, units.clock)}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** "05:00–13:00", the day's longest window, or null without one. */
export function windowText(day: DaySummary, units: UnitPreferences, tz: string): string | null {
  if (!day.best) return null
  return `${formatHour(day.best.start, tz, units.clock)}–${formatHour(day.best.end, tz, units.clock)}`
}

export function limitsSummary(l: FishingLimits, units: UnitPreferences): string {
  const parts = [
    `wind up to ${formatWind(l.wind, units.wind)}`,
    `gusts ${formatWind(l.gusts, units.wind)}`,
    `waves ${formatWaveHeight(l.waveHeight, units)}`,
    l.minPeriod > 0 ? `period ${l.minPeriod} s or longer` : null,
    `${l.rangeKm} km out`,
    l.daylightOnly ? 'daylight only' : null,
  ]
  return parts.filter(Boolean).join(' · ')
}
