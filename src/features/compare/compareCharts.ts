import type { EChartsCoreOption } from 'echarts/core'
import type { DailyPoint, Forecast } from '../../types/weather'
import {
  UNIT_LABELS,
  convertPrecipitation,
  convertTemperature,
  convertWind,
  formatPercent,
  formatPrecipitation,
  formatTemperature,
  formatWind,
  type UnitPreferences,
} from '../../utils/units'
import type { LegendItem } from '../charts/ChartFrame'
import { CHART } from '../charts/theme'

/** Days compared: the near-term week, where a side-by-side reading is most meaningful. */
export const COMPARE_DAYS = 7
/** Lines can cross anywhere, so every pair of colours must stay distinguishable. */
export const MAX_COMPARED = 3

/**
 * Categorical slots validated all-pairs on the app background (#0a0d12) for
 * normal vision and colour-vision deficiency. Slot 4 of the reference palette
 * is a yellow too close to the amber reserved for "selected", so the
 * comparison stops at three places rather than borrowing a failing hue.
 */
export const SERIES = [
  { color: '#338ced', line: 'solid', symbol: 'circle' },
  { color: '#e76624', line: 'dashed', symbol: 'rect' },
  { color: '#00a888', line: 'dotted', symbol: 'triangle' },
] as const

export type CompareVariable = 'high' | 'low' | 'precipitation' | 'chance' | 'gusts'

export const COMPARE_VARIABLES: { id: CompareVariable; label: string }[] = [
  { id: 'high', label: 'High' },
  { id: 'low', label: 'Low' },
  { id: 'precipitation', label: 'Precipitation' },
  { id: 'chance', label: 'Chance of precipitation' },
  { id: 'gusts', label: 'Gusts' },
]

interface VariableDef {
  title: string
  unit: (u: UnitPreferences) => string
  raw: (d: DailyPoint) => number | null
  convert: (v: number, u: UnitPreferences) => number
  format: (v: number | null, u: UnitPreferences) => string
  zeroBased: boolean
}

const VARIABLES: Record<CompareVariable, VariableDef> = {
  high: {
    title: 'Daily high',
    unit: (u) => UNIT_LABELS.temperature[u.temperature],
    raw: (d) => d.temperatureMax,
    convert: (v, u) => convertTemperature(v, u.temperature),
    format: (v, u) => formatTemperature(v, u.temperature),
    zeroBased: false,
  },
  low: {
    title: 'Daily low',
    unit: (u) => UNIT_LABELS.temperature[u.temperature],
    raw: (d) => d.temperatureMin,
    convert: (v, u) => convertTemperature(v, u.temperature),
    format: (v, u) => formatTemperature(v, u.temperature),
    zeroBased: false,
  },
  precipitation: {
    title: 'Daily precipitation total',
    unit: (u) => UNIT_LABELS.precipitation[u.precipitation],
    raw: (d) => d.precipitationSum,
    convert: (v, u) => convertPrecipitation(v, u.precipitation),
    format: (v, u) => formatPrecipitation(v, u.precipitation),
    zeroBased: true,
  },
  chance: {
    title: 'Highest chance of precipitation',
    unit: () => '%',
    raw: (d) => d.precipitationProbabilityMax,
    convert: (v) => v,
    format: (v) => formatPercent(v),
    zeroBased: true,
  },
  gusts: {
    title: 'Daily maximum gusts',
    unit: (u) => UNIT_LABELS.wind[u.wind],
    raw: (d) => d.windGustsMax,
    convert: (v, u) => convertWind(v, u.wind),
    format: (v, u) => formatWind(v, u.wind),
    zeroBased: true,
  },
}

export interface ComparedPlace {
  key: string
  label: string
  forecast: Forecast
}

export interface Comparison {
  title: string
  description: string
  option: EChartsCoreOption
  legend: LegendItem[]
  /** Day headings: "Today", "Day 2" … (each place's own calendar day). */
  days: string[]
  /** Formatted values per place, for the table view. */
  rows: { key: string; label: string; values: string[] }[]
}

export function dayHeading(index: number): string {
  return index === 0 ? 'Today' : index === 1 ? 'Tomorrow' : `Day ${index + 1}`
}

export function buildComparison(variable: CompareVariable, places: ComparedPlace[], units: UnitPreferences): Comparison {
  const def = VARIABLES[variable]
  const unit = def.unit(units)
  const days = Array.from({ length: COMPARE_DAYS }, (_, i) => dayHeading(i))

  const data = places.map((p) =>
    days.map((_, i) => {
      const d = p.forecast.daily[i]
      const v = d ? def.raw(d) : null
      return v === null ? null : Math.round(def.convert(v, units) * 10) / 10
    }),
  )

  const series = places.map((p, i) => {
    const s = SERIES[i % SERIES.length]
    return {
      name: p.label,
      type: 'line',
      data: data[i],
      connectNulls: false,
      symbol: s.symbol,
      symbolSize: 7,
      lineStyle: { width: 2, color: s.color, type: s.line },
      itemStyle: { color: s.color },
      // Direct label at the line end: identity never depends on colour or the legend alone.
      endLabel: { show: data[i].some((v) => v !== null), formatter: p.label, color: CHART.text2, fontSize: 11, distance: 6 },
      labelLayout: { moveOverlap: 'shiftY' },
      emphasis: { focus: 'series' },
    }
  })

  const option: EChartsCoreOption = {
    // No draw-in sweep: it slides end labels from a line's first point, which may be missing.
    animation: false,
    textStyle: { fontFamily: CHART.sans, color: CHART.text2 },
    grid: { left: 8, right: 96, top: 28, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis',
      confine: true,
      backgroundColor: CHART.surface,
      borderColor: CHART.lineStrong,
      textStyle: { color: CHART.text1, fontSize: 12, fontFamily: CHART.sans },
      axisPointer: { type: 'line', lineStyle: { color: CHART.lineStrong } },
      valueFormatter: (v: number | null) => (v === null || v === undefined ? '—' : `${v}${unit === '%' ? '' : ' '}${unit}`),
    },
    xAxis: {
      type: 'category',
      data: days,
      boundaryGap: false,
      axisLine: { lineStyle: { color: CHART.lineStrong } },
      axisTick: { show: false },
      axisLabel: { color: CHART.text3, fontSize: 11, fontFamily: CHART.mono },
    },
    yAxis: {
      type: 'value',
      name: unit,
      nameTextStyle: { color: CHART.text3, fontSize: 11, align: 'left', padding: [0, 0, 0, -4] },
      scale: !def.zeroBased,
      min: def.zeroBased ? 0 : undefined,
      max: variable === 'chance' ? 100 : undefined,
      splitNumber: 4,
      axisLabel: { color: CHART.text3, fontSize: 11, fontFamily: CHART.mono },
      splitLine: { lineStyle: { color: CHART.line } },
    },
    series,
  }

  const rows = places.map((p) => ({
    key: p.key,
    label: p.label,
    values: days.map((_, i) => {
      const d = p.forecast.daily[i]
      return def.format(d ? def.raw(d) : null, units)
    }),
  }))

  const summary = places
    .map((p, i) => {
      const known = data[i].filter((v): v is number => v !== null)
      if (!known.length) return `${p.label}: no values`
      const sep = unit === '%' ? '' : ' '
      return `${p.label} ${Math.round(Math.min(...known))} to ${Math.round(Math.max(...known))}${sep}${unit}`
    })
    .join('; ')

  return {
    title: def.title,
    description: `${def.title} over the next ${COMPARE_DAYS} days for ${places.length} places: ${summary}.`.replace(/-(\d)/g, '−$1'),
    option,
    legend: places.map((p, i) => {
      const s = SERIES[i % SERIES.length]
      return { label: p.label, color: s.color, style: s.line }
    }),
    days,
    rows,
  }
}
