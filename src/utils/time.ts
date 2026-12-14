import type { ClockFormat } from './units'

// All weather times are formatted in the *forecast location's* timezone,
// not the viewer's, and labelled as such in the UI.

const cache = new Map<string, Intl.DateTimeFormat>()

function formatter(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = JSON.stringify(options)
  let f = cache.get(key)
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', options)
    cache.set(key, f)
  }
  return f
}

/** "14:30" or "2:30 pm" in the given IANA timezone. */
export function formatClock(date: Date, timeZone: string, clock: ClockFormat): string {
  return formatter({
    hour: clock === '24h' ? '2-digit' : 'numeric',
    minute: '2-digit',
    hourCycle: clock === '24h' ? 'h23' : 'h12',
    timeZone,
  }).format(date)
}

/** Hour label for hourly strips: "14:00" / "2 pm". */
export function formatHour(date: Date, timeZone: string, clock: ClockFormat): string {
  return clock === '24h'
    ? formatClock(date, timeZone, '24h')
    : formatter({ hour: 'numeric', hourCycle: 'h12', timeZone }).format(date)
}

/** "Mon 15 Dec" in the given timezone. */
export function formatDay(date: Date, timeZone: string): string {
  return formatter({ weekday: 'short', day: 'numeric', month: 'short', timeZone }).format(date)
}

/** Calendar day key ("2026-12-14") of an instant in a timezone. */
export function dayKey(date: Date, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).format(date)
}

/** "Today", "Tomorrow", or "Mon 15 Dec", relative to `now` in the location's timezone. */
export function relativeDay(date: Date, timeZone: string, now: Date = new Date()): string {
  const target = dayKey(date, timeZone)
  if (target === dayKey(now, timeZone)) return 'Today'
  if (target === dayKey(new Date(now.getTime() + 86_400_000), timeZone)) return 'Tomorrow'
  return formatDay(date, timeZone)
}

/** "3 min ago" style age, for data freshness labels. */
export function formatAge(from: Date, now: Date = new Date()): string {
  const minutes = Math.round((now.getTime() - from.getTime()) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  return hours === 1 ? '1 hour ago' : `${hours} hours ago`
}

/** Short zone name for an instant, e.g. "GMT+2", "CET" or "UTC". */
export function zoneAbbreviation(date: Date, timeZone: string): string {
  const part = formatter({ timeZoneName: 'short', timeZone })
    .formatToParts(date)
    .find((p) => p.type === 'timeZoneName')
  return part?.value ?? timeZone
}

/** Lead time from the current hour: "Now", "+5 h", "+1 d 3 h". */
export function formatLead(valid: Date, now: Date): string {
  const hourStart = now.getTime() - (now.getTime() % 3_600_000)
  const hours = Math.round((valid.getTime() - hourStart) / 3_600_000)
  if (hours === 0) return 'Now'
  const sign = hours > 0 ? '+' : '−'
  const h = Math.abs(hours)
  if (h < 24) return `${sign}${h} h`
  const rest = h % 24
  return rest === 0 ? `${sign}${h / 24} d` : `${sign}${Math.floor(h / 24)} d ${rest} h`
}

/** Minutes from now for frames 10 minutes apart: "Now", "20 min ago", "+30 min", "1 h 10 min ago". */
export function formatFrameOffset(time: Date, now: Date): string {
  const minutes = Math.round((time.getTime() - now.getTime()) / 60_000)
  if (Math.abs(minutes) < 5) return 'Now'
  const m = Math.abs(minutes)
  const span = m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
  return minutes < 0 ? `${span} ago` : `+${span}`
}
