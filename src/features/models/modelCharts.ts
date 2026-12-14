import type { ModelForecast, ModelInfo, ModelSeries } from '../../types/models'
import { dayKey, formatDay, formatHour } from '../../utils/time'
import {
  NO_DATA,
  UNIT_LABELS,
  convertPrecipitation,
  convertTemperature,
  convertWind,
  type UnitPreferences,
} from '../../utils/units'
import type { LegendItem } from '../charts/ChartFrame'
import { base, tooltipHtml, type ChartSpec, type Frame, type Row } from '../charts/forecastCharts'
import { CHART } from '../charts/theme'
import { SERIES } from '../compare/compareCharts'

/** Lines can cross anywhere, so every pair of colours must stay distinguishable: three validated slots. */
export const MAX_MODELS = SERIES.length

export type ModelVariable = keyof ModelSeries

export const MODEL_VARIABLES: { id: ModelVariable; label: string }[] = [
  { id: 'temperature', label: 'Temperature' },
  { id: 'windSpeed', label: 'Wind speed' },
  { id: 'precipitation', label: 'Precipitation' },
]

/** A chosen model and its fixed colour slot: removing one model never repaints the others. */
export interface SelectedModel {
  info: ModelInfo
  slot: number
}

type Value = number | null

interface VariableDef {
  title: string
  unit: (u: UnitPreferences) => string
  convert: (v: number, u: UnitPreferences) => number
  digits: (u: UnitPreferences) => number
  /** Hourly lines, or daily totals (hourly amounts are too noisy to compare by eye). */
  daily: boolean
  /** How one model's day is summarised in the table. */
  summary: 'range' | 'max' | 'total'
  summaryTitle: string
  zeroBased: boolean
}

const VARIABLES: Record<ModelVariable, VariableDef> = {
  temperature: {
    title: 'Temperature by model',
    unit: (u) => UNIT_LABELS.temperature[u.temperature],
    convert: (v, u) => convertTemperature(v, u.temperature),
    digits: () => 0,
    daily: false,
    summary: 'range',
    summaryTitle: 'Daily low to high',
    zeroBased: false,
  },
  windSpeed: {
    title: 'Wind speed by model',
    unit: (u) => UNIT_LABELS.wind[u.wind],
    convert: (v, u) => convertWind(v, u.wind),
    digits: (u) => (u.wind === 'ms' ? 1 : 0),
    daily: false,
    summary: 'max',
    summaryTitle: 'Daily highest wind speed',
    zeroBased: true,
  },
  precipitation: {
    title: 'Daily precipitation by model',
    unit: (u) => UNIT_LABELS.precipitation[u.precipitation],
    convert: (v, u) => convertPrecipitation(v, u.precipitation),
    digits: (u) => (u.precipitation === 'in' ? 2 : 1),
    daily: true,
    summary: 'total',
    summaryTitle: 'Daily total',
    zeroBased: true,
  },
}

export interface ModelComparison extends ChartSpec {
  unit: string
  /** Local calendar days, "Mon 14 Dec". */
  days: string[]
  summaryTitle: string
  /** Per model, one formatted summary per day; NO_DATA where the day is incomplete. */
  rows: { id: string; label: string; values: string[] }[]
  /** Per day, the widest gap between the selected models; NO_DATA if it can't be measured. */
  gaps: string[]
  gapTitle: string
  /** Where a model's forecast stops inside the window. */
  endings: { id: string; label: string; ends: Date }[]
}

function fmt(v: number, digits: number): string {
  const s = v.toFixed(digits)
  return (Number(s) === 0 ? (0).toFixed(digits) : s).replace('-', '−')
}

function spread(values: Value[]): number | null {
  if (values.length < 2 || values.some((v) => v === null)) return null
  const known = values as number[]
  return Math.max(...known) - Math.min(...known)
}

/** Indices of the shared time axis grouped by local calendar day. */
function groupDays(times: Date[], timeZone: string): { key: string; date: Date; indices: number[] }[] {
  const days: { key: string; date: Date; indices: number[] }[] = []
  times.forEach((t, i) => {
    const key = dayKey(t, timeZone)
    const last = days[days.length - 1]
    if (last?.key === key) last.indices.push(i)
    else days.push({ key, date: t, indices: [i] })
  })
  return days
}

/**
 * Compares the chosen models for one variable. Values are converted to the
 * user's units first, so gaps are true differences (a 2 °C gap is 3.6 °F,
 * not a converted temperature). A gap is only measured where every chosen
 * model has a value: when one model's range ends, the gap stops rather than
 * quietly shrinking to the models that remain.
 */
export function buildModelComparison(
  variable: ModelVariable,
  forecast: ModelForecast,
  selected: SelectedModel[],
  units: UnitPreferences,
  now: Date,
): ModelComparison {
  const def = VARIABLES[variable]
  const unit = def.unit(units)
  const digits = def.digits(units)
  const sep = unit === '%' ? '' : ' '
  const tz = forecast.timezone
  const days = groupDays(forecast.times, tz)

  const hourly = selected.map((m) =>
    forecast.series[m.info.id][variable].map((v) => (v === null ? null : def.convert(v, units))),
  )

  // Daily totals or summaries: a day counts only when every hour is present.
  const complete = (values: Value[], indices: number[]) =>
    indices.every((i) => values[i] !== null) ? indices.map((i) => values[i] as number) : null
  const dailyTotals = hourly.map((values) =>
    days.map((d) => {
      const hours = complete(values, d.indices)
      return hours ? hours.reduce((a, b) => a + b, 0) : null
    }),
  )

  // ---- chart data
  const hourStart = now.getTime() - (now.getTime() % 3_600_000)
  const first = Math.max(0, forecast.times.findIndex((t) => t.getTime() >= hourStart))
  const indices = def.daily ? days.map((_, i) => i) : forecast.times.slice(first).map((_, i) => first + i)
  const plotted: Value[][] = def.daily ? dailyTotals : hourly.map((values) => indices.map((i) => values[i]))
  const round = (v: Value) => (v === null ? null : Number(v.toFixed(def.daily ? digits : 1)))
  const series = plotted.map((values) => values.map(round))

  const low: Value[] = []
  const width: Value[] = []
  series[0]?.forEach((_, k) => {
    const column = series.map((s) => s[k])
    const gap = spread(column)
    low.push(gap === null ? null : Math.min(...(column as number[])))
    width.push(gap === null ? null : Number(gap.toFixed(2)))
  })

  const categories = def.daily
    ? days.map((d) => formatDay(d.date, tz))
    : indices.map((i, k) => {
        const t = forecast.times[i]
        const dayStart = k === 0 || dayKey(t, tz) !== dayKey(forecast.times[indices[k - 1]], tz)
        return dayStart ? formatDay(t, tz).replace(/ \w+$/, '') : formatHour(t, tz, units.clock)
      })
  const isDayStart = (k: number) =>
    def.daily || k === 0 || dayKey(forecast.times[indices[k]], tz) !== dayKey(forecast.times[indices[k - 1]], tz)

  const valueText = (v: Value) => (v === null ? NO_DATA : `${fmt(v, digits)}${sep}${unit}`)
  const frame: Frame = {
    categories,
    showLabel: isDayStart,
    tooltip: (k) => {
      const title = def.daily
        ? `${formatDay(days[k].date, tz)} total`
        : `${formatDay(forecast.times[indices[k]], tz)} ${formatHour(forecast.times[indices[k]], tz, units.clock)}`
      const rows: Row[] = selected.map((m, j) => [m.info.name, valueText(series[j][k])])
      if (selected.length > 1) rows.push(['Gap between models', width[k] === null ? NO_DATA : `${fmt(width[k], 1)}${sep}${unit}`])
      return tooltipHtml(title, rows)
    },
    unit,
    scale: !def.zeroBased,
    yMin: def.zeroBased ? 0 : undefined,
  }

  const bandSeries =
    selected.length > 1
      ? [
          {
            name: 'band-base',
            type: 'line',
            data: low,
            stack: 'band',
            symbol: 'none',
            lineStyle: { opacity: 0 },
            silent: true,
            z: 1,
          },
          {
            name: 'Range between models',
            type: 'line',
            data: width,
            stack: 'band',
            symbol: 'none',
            lineStyle: { opacity: 0 },
            areaStyle: { color: CHART.band, opacity: 1 },
            silent: true,
            z: 1,
          },
        ]
      : []

  const modelSeries = selected.map((m, j) => {
    const s = SERIES[m.slot]
    return {
      name: m.info.name,
      type: 'line',
      data: series[j],
      connectNulls: false,
      symbol: s.symbol,
      symbolSize: 7,
      showSymbol: def.daily,
      lineStyle: { width: 2, color: s.color, type: s.line },
      itemStyle: { color: s.color },
      // Direct labels: identity never rests on colour or the legend alone.
      endLabel: { show: true, formatter: m.info.name, color: CHART.text2, fontSize: 11, distance: 6 },
      labelLayout: { moveOverlap: 'shiftY' },
      emphasis: { disabled: true },
      z: 3,
    }
  })

  const option = base(frame, [...bandSeries, ...modelSeries])
  option.grid = { left: 8, right: 88, top: 28, bottom: 8, containLabel: true }
  if (def.daily) (option.xAxis as { boundaryGap: boolean }).boundaryGap = false

  // ---- table
  const dayLabels = days.map((d) => formatDay(d.date, tz))
  const rows = selected.map((m, j) => ({
    id: m.info.id,
    label: m.info.name,
    values: days.map((d, k) => {
      if (def.summary === 'total') return dailyTotals[j][k] === null ? NO_DATA : fmt(dailyTotals[j][k] as number, digits)
      const hours = complete(hourly[j], d.indices)
      if (!hours) return NO_DATA
      const hi = Math.max(...hours)
      return def.summary === 'max' ? fmt(hi, digits) : `${fmt(Math.min(...hours), digits)} to ${fmt(hi, digits)}`
    }),
  }))

  const dayGaps: Value[] = days.map((d, k) => {
    if (selected.length < 2) return null
    if (def.daily) return spread(dailyTotals.map((t) => t[k]))
    const gaps = d.indices.map((i) => spread(hourly.map((h) => h[i])))
    return gaps.some((g) => g === null) ? null : Math.max(...(gaps as number[]))
  })
  const gapDigits = def.daily ? digits : 1
  const gaps = dayGaps.map((g) => (g === null ? NO_DATA : fmt(g, gapDigits)))

  const endings = selected.flatMap((m, j) => {
    const values = hourly[j]
    let last = -1
    values.forEach((v, i) => {
      if (v !== null) last = i
    })
    return last >= 0 && last < values.length - 1 ? [{ id: m.info.id, label: m.info.name, ends: forecast.times[last] }] : []
  })

  // ---- text alternative
  const names = selected.map((m) => m.info.name).join(', ')
  const measured = dayGaps.flatMap((g, k) => (g === null ? [] : [{ g, k }]))
  let gapText = ''
  if (selected.length > 1 && measured.length) {
    const widest = measured.reduce((a, b) => (b.g > a.g ? b : a))
    gapText = ` Widest gap between models: ${fmt(widest.g, gapDigits)}${sep}${unit} on ${dayLabels[widest.k]}; on ${dayLabels[measured[0].k]} it is ${fmt(measured[0].g, gapDigits)}${sep}${unit}.`
  }
  const endText = endings.map((e) => ` ${e.label} ends ${formatDay(e.ends, tz)} ${formatHour(e.ends, tz, units.clock)}.`).join('')

  const legend: LegendItem[] = selected.map((m) => ({ label: m.info.name, color: SERIES[m.slot].color, style: SERIES[m.slot].line }))
  if (selected.length > 1) legend.push({ label: 'Range between models', color: CHART.bandKey, style: 'bar' })

  return {
    title: def.title,
    description: `${def.title} for the next ${days.length} days: ${names}.${gapText}${endText}`,
    option,
    legend,
    unit,
    days: dayLabels,
    summaryTitle: def.summaryTitle,
    rows,
    gaps,
    gapTitle: def.daily ? 'Gap between daily totals' : 'Widest hourly gap',
    endings,
  }
}
