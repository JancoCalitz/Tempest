import type { DailyPoint } from '../types/weather'

type SunDay = Pick<DailyPoint, 'sunrise' | 'sunset' | 'daylightDuration'>

const DAY_S = 86_400

/**
 * Polar night and midnight sun. Open-Meteo reports both with placeholder times
 * at midnight (sunrise equal to sunset, or a full day apart), which must not be
 * shown as real sunrise and sunset times.
 */
export function sunState(day: SunDay): 'polar-night' | 'midnight-sun' | 'normal' {
  const d = day.daylightDuration
  if (d !== null) {
    if (d <= 0) return 'polar-night'
    if (d >= DAY_S - 60) return 'midnight-sun'
    return 'normal'
  }
  if (day.sunrise && day.sunset) {
    const span = (day.sunset.getTime() - day.sunrise.getTime()) / 1000
    if (span === 0) return 'polar-night'
    if (span >= DAY_S - 60) return 'midnight-sun'
  }
  return 'normal'
}

/** Sunrise or sunset as text: a clock time, or why there is none. */
export function sunText(day: SunDay | undefined, which: 'sunrise' | 'sunset', clock: (d: Date | null) => string): string {
  if (!day) return clock(null)
  const state = sunState(day)
  if (state === 'polar-night') return 'None (polar night)'
  if (state === 'midnight-sun') return 'None (midnight sun)'
  return clock(day[which])
}

/** True between sunrise and sunset, false outside, null when the day's times are unknown. */
export function isDaylight(time: Date, days: DailyPoint[]): boolean | null {
  const t = time.getTime() + 1_800_000 // the middle of the hour
  // The local day the hour falls in: the last one starting at or before it.
  const day = days.filter((d) => d.date.getTime() <= t).at(-1)
  if (!day || t - day.date.getTime() >= 25 * 3_600_000 || !day.sunrise || !day.sunset) return null
  return t >= day.sunrise.getTime() && t < day.sunset.getTime()
}
