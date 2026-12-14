import type { DailyHistory } from '../../types/history'

// Monthly and seasonal summaries from daily ERA5 data, and anomalies against
// a stated reference period. A month counts only when every one of its days
// has a value; partial months are never scaled up or treated as complete.

/** WMO standard reference period. */
export const REFERENCE = { start: '1991-01-01', end: '2020-12-31', label: '1991–2020', years: 30 } as const

export interface MonthStat {
  /** "2026-11" */
  key: string
  year: number
  /** 1–12 */
  month: number
  /** Mean of the daily means, °C; null unless every day is present. */
  temperature: number | null
  /** Total, mm; null unless every day is present. */
  precipitation: number | null
}

export interface MonthlyNormal {
  month: number
  temperature: number | null
  precipitation: number | null
  /** Complete years that went into each value. */
  temperatureYears: number
  precipitationYears: number
}

export interface Season {
  /** "Dec 2025 – Feb 2026": named by months, so it reads the same in both hemispheres. */
  label: string
  months: MonthStat[]
  temperature: number | null
  precipitation: number | null
  normalTemperature: number | null
  normalPrecipitation: number | null
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const monthName = (month: number) => MONTHS[month - 1]
export const monthLabel = (m: Pick<MonthStat, 'year' | 'month'>) => `${monthName(m.month)} ${m.year}`

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

/** One entry per calendar month present in the data, in date order. */
export function monthlyStats(h: DailyHistory): MonthStat[] {
  const groups = new Map<string, { temps: (number | null)[]; precip: (number | null)[] }>()
  h.dates.forEach((d, i) => {
    const key = d.slice(0, 7)
    const g = groups.get(key) ?? { temps: [], precip: [] }
    g.temps.push(h.temperatureMean[i])
    g.precip.push(h.precipitation[i])
    groups.set(key, g)
  })
  return [...groups].map(([key, g]) => {
    const year = Number(key.slice(0, 4))
    const month = Number(key.slice(5, 7))
    const full = (values: (number | null)[]) =>
      values.length === daysInMonth(year, month) && values.every((v) => v !== null) ? (values as number[]) : null
    const t = full(g.temps)
    const p = full(g.precip)
    return { key, year, month, temperature: t && mean(t), precipitation: p && sum(p) }
  })
}

/** Average of each calendar month over the reference years; incomplete months are left out and counted. */
export function monthlyNormals(stats: MonthStat[]): MonthlyNormal[] {
  return Array.from({ length: 12 }, (_, i) => {
    const month = i + 1
    const ofMonth = stats.filter((s) => s.month === month)
    const t = ofMonth.flatMap((s) => (s.temperature === null ? [] : [s.temperature]))
    const p = ofMonth.flatMap((s) => (s.precipitation === null ? [] : [s.precipitation]))
    return {
      month,
      temperature: t.length ? mean(t) : null,
      precipitation: p.length ? mean(p) : null,
      temperatureYears: t.length,
      precipitationYears: p.length,
    }
  })
}

/** The last `count` months, ending with the latest month that is complete. */
export function recentMonths(stats: MonthStat[], count: number): MonthStat[] {
  let last = stats.length - 1
  while (last >= 0 && stats[last].temperature === null && stats[last].precipitation === null) last--
  return last < 0 ? [] : stats.slice(Math.max(0, last - count + 1), last + 1)
}

/**
 * The last `count` complete meteorological seasons (Dec–Feb, Mar–May,
 * Jun–Aug, Sep–Nov). A season needs all three of its months complete.
 */
export function seasons(stats: MonthStat[], normals: MonthlyNormal[] | null, count: number): Season[] {
  const byKey = new Map(stats.map((s) => [s.key, s]))
  const found: Season[] = []
  for (let i = stats.length - 1; i >= 0 && found.length < count; i--) {
    const end = stats[i]
    // Seasons end in Feb, May, Aug and Nov.
    if (end.month % 3 !== 2) continue
    const months = [2, 1, 0].map((back) => {
      const d = new Date(Date.UTC(end.year, end.month - 1 - back, 1))
      return byKey.get(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`)
    })
    if (months.some((m) => !m || m.temperature === null || m.precipitation === null)) continue
    const ms = months as MonthStat[]
    const n = normals && ms.map((m) => normals[m.month - 1])
    const normalOf = (pick: (x: MonthlyNormal) => number | null, combine: (xs: number[]) => number) => {
      if (!n) return null
      const values = n.map(pick)
      return values.every((v) => v !== null) ? combine(values as number[]) : null
    }
    found.push({
      label: `${monthLabel(ms[0])} – ${monthLabel(ms[2])}`,
      months: ms,
      temperature: mean(ms.map((m) => m.temperature as number)),
      precipitation: sum(ms.map((m) => m.precipitation as number)),
      normalTemperature: normalOf((x) => x.temperature, mean),
      normalPrecipitation: normalOf((x) => x.precipitation, sum),
    })
  }
  return found.reverse()
}

/** Difference from normal, °C. */
export function temperatureAnomaly(value: number | null, normal: number | null): number | null {
  return value === null || normal === null ? null : value - normal
}

/** Percent of normal; null when the normal is too small to divide by meaningfully. */
export function precipitationPercent(value: number | null, normal: number | null): number | null {
  return value === null || normal === null || normal < 0.1 ? null : (value / normal) * 100
}
