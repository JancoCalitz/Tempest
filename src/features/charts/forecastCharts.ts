import type { EChartsCoreOption } from 'echarts/core'
import type { DailyPoint, HourlyPoint } from '../../types/weather'
import { LOWER_CONFIDENCE_FROM_DAY } from '../../utils/forecast'
import { dayKey, formatDay, formatHour } from '../../utils/time'
import {
  NO_DATA,
  UNIT_LABELS,
  compassPoint,
  convertPrecipitation,
  convertTemperature,
  convertWind,
  formatPercent,
  formatPrecipitation,
  formatTemperature,
  formatUv,
  formatWind,
  type UnitPreferences,
} from '../../utils/units'
import type { LegendItem } from './ChartFrame'
import { CHART } from './theme'

/** A chart ready to render: ECharts option plus its text alternative and legend. */
export interface ChartSpec {
  title: string
  description: string
  option: EChartsCoreOption
  legend: LegendItem[]
}

export type HourlyMetric = 'temperature' | 'precipitation' | 'wind' | 'humidity' | 'uv'
export type DailyMetric = 'temperature' | 'precipitation' | 'wind'

export const HOURLY_METRICS: { id: HourlyMetric; label: string }[] = [
  { id: 'temperature', label: 'Temperature' },
  { id: 'precipitation', label: 'Precipitation' },
  { id: 'wind', label: 'Wind' },
  { id: 'humidity', label: 'Humidity and cloud' },
  { id: 'uv', label: 'UV index' },
]

export const DAILY_METRICS: { id: DailyMetric; label: string }[] = [
  { id: 'temperature', label: 'Temperature' },
  { id: 'precipitation', label: 'Precipitation' },
  { id: 'wind', label: 'Wind' },
]

// ------------------------------------------------------------------ helpers

type Value = number | null
export type Row = [label: string, value: string]

function convert(values: Value[], fn: (v: number) => number, digits = 1): Value[] {
  const f = 10 ** digits
  return values.map((v) => (v === null ? null : Math.round(fn(v) * f) / f))
}

function range(values: Value[]): [number, number] | null {
  const known = values.filter((v): v is number => v !== null)
  return known.length ? [Math.min(...known), Math.max(...known)] : null
}

/** "from 12 to 28 °C", or a note that nothing is known. */
function rangeText(values: Value[], unit: string, digits = 0): string {
  const r = range(values)
  if (!r) return 'no values available'
  const fmt = (v: number) => (Math.round(v * 10 ** digits) / 10 ** digits).toString().replace('-', '−')
  const sep = unit === '%' || unit === '' ? '' : ' '
  return r[0] === r[1] ? `${fmt(r[0])}${sep}${unit} throughout` : `from ${fmt(r[0])} to ${fmt(r[1])}${sep}${unit}`
}

export function tooltipHtml(title: string, rows: Row[]): string {
  const body = rows
    .map(
      ([label, value]) =>
        `<div style="display:flex;justify-content:space-between;gap:16px"><span style="color:${CHART.text2}">${label}</span><span style="font-family:${CHART.mono}">${value}</span></div>`,
    )
    .join('')
  return `<div style="font-weight:500;margin-bottom:4px">${title}</div>${body}`
}

export interface Frame {
  categories: string[]
  /** Which category indices get an axis label and a day divider. */
  showLabel: (index: number) => boolean
  tooltip: (index: number) => string
  unit: string
  yMin?: number
  yMax?: number
  /** Let the axis start away from zero (temperature); amounts start at zero. */
  scale?: boolean
}

export function base(frame: Frame, series: unknown[]): EChartsCoreOption {
  return {
    textStyle: { fontFamily: CHART.sans, color: CHART.text2 },
    grid: { left: 8, right: 12, top: 28, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis',
      confine: true,
      backgroundColor: CHART.surface,
      borderColor: CHART.lineStrong,
      borderWidth: 1,
      padding: [8, 10],
      textStyle: { color: CHART.text1, fontSize: 12, fontFamily: CHART.sans },
      axisPointer: { type: 'line', lineStyle: { color: CHART.lineStrong, width: 1 } },
      formatter: (params: { dataIndex: number }[] | { dataIndex: number }) => {
        const first = Array.isArray(params) ? params[0] : params
        return first ? frame.tooltip(first.dataIndex) : ''
      },
    },
    xAxis: {
      type: 'category',
      data: frame.categories,
      boundaryGap: true,
      axisLine: { lineStyle: { color: CHART.lineStrong } },
      axisTick: { show: false },
      axisLabel: {
        interval: (i: number) => frame.showLabel(i),
        color: CHART.text3,
        fontSize: 11,
        fontFamily: CHART.mono,
        hideOverlap: true,
      },
      splitLine: { show: true, interval: (i: number) => frame.showLabel(i), lineStyle: { color: CHART.line } },
    },
    yAxis: {
      type: 'value',
      name: frame.unit,
      nameTextStyle: { color: CHART.text3, fontSize: 11, align: 'left', padding: [0, 0, 0, -4] },
      scale: frame.scale ?? false,
      min: frame.yMin,
      max: frame.yMax,
      splitNumber: 4,
      axisLabel: { color: CHART.text3, fontSize: 11, fontFamily: CHART.mono },
      splitLine: { lineStyle: { color: CHART.line } },
    },
    series,
  }
}

function line(name: string, data: Value[], style: 'solid' | 'dashed', color: string) {
  return {
    name,
    type: 'line',
    data,
    symbol: 'none',
    // Gaps stay gaps: a missing hour is not interpolated or zeroed.
    connectNulls: false,
    lineStyle: { width: 2, color, type: style },
    itemStyle: { color },
    emphasis: { disabled: true },
  }
}

function bars(name: string, data: Value[], color = CHART.data) {
  return {
    name,
    type: 'bar',
    data,
    barMaxWidth: 12,
    itemStyle: { color, borderRadius: [2, 2, 0, 0] },
    emphasis: { disabled: true },
  }
}

// ------------------------------------------------------------------- hourly

interface HourlyContext {
  hours: HourlyPoint[]
  timeZone: string
  units: UnitPreferences
}

function hourlyFrame(ctx: HourlyContext, unit: string, rows: (h: HourlyPoint) => Row[], extra: Partial<Frame> = {}): Frame {
  const { hours, timeZone, units } = ctx
  const long = hours.length > 72
  const isDayStart = (i: number) => i > 0 && dayKey(hours[i].time, timeZone) !== dayKey(hours[i - 1].time, timeZone)
  const categories = hours.map((h, i) =>
    long || i === 0 || isDayStart(i) ? formatDay(h.time, timeZone).replace(/ \w+$/, '') : formatHour(h.time, timeZone, units.clock),
  )
  return {
    categories,
    // Long ranges: one label per day. Two days: every six hours.
    showLabel: long ? (i) => i === 0 || isDayStart(i) : (i) => i === 0 || isDayStart(i) || hours[i].time.getUTCHours() % 6 === 0,
    tooltip: (i) => {
      const h = hours[i]
      return tooltipHtml(`${formatDay(h.time, timeZone)} ${formatHour(h.time, timeZone, units.clock)}`, rows(h))
    },
    unit,
    ...extra,
  }
}

const SPAN = (n: number) => (n > 72 ? `next ${Math.round(n / 24)} days` : `next ${n} hours`)

/** Charts for one hourly metric. Different units are separate charts, never a second axis. */
export function hourlyCharts(metric: HourlyMetric, ctx: HourlyContext): ChartSpec[] {
  const { hours, units } = ctx
  const span = SPAN(hours.length)
  const t = UNIT_LABELS.temperature[units.temperature]
  const w = UNIT_LABELS.wind[units.wind]
  const p = UNIT_LABELS.precipitation[units.precipitation]

  switch (metric) {
    case 'temperature': {
      const temp = convert(hours.map((h) => h.temperature), (v) => convertTemperature(v, units.temperature))
      const feels = convert(hours.map((h) => h.apparentTemperature), (v) => convertTemperature(v, units.temperature))
      const frame = hourlyFrame(
        ctx,
        t,
        (h) => [
          ['Temperature', formatTemperature(h.temperature, units.temperature)],
          ['Feels like', formatTemperature(h.apparentTemperature, units.temperature)],
          ['Dew point', formatTemperature(h.dewPoint, units.temperature)],
        ],
        { scale: true },
      )
      return [
        {
          title: 'Temperature',
          description: `Hourly temperature for the ${span}, ${rangeText(temp, t)}. Feels-like temperature is the dashed line.`,
          option: base(frame, [line('Temperature', temp, 'solid', CHART.data), line('Feels like', feels, 'dashed', CHART.secondary)]),
          legend: [
            { label: 'Temperature', color: CHART.data, style: 'solid' },
            { label: 'Feels like', color: CHART.secondary, style: 'dashed' },
          ],
        },
      ]
    }
    case 'precipitation': {
      const chance = hours.map((h) => h.precipitationProbability)
      const amount = convert(hours.map((h) => h.precipitation), (v) => convertPrecipitation(v, units.precipitation), 2)
      const rows = (h: HourlyPoint): Row[] => [
        ['Chance', formatPercent(h.precipitationProbability)],
        ['Amount', formatPrecipitation(h.precipitation, units.precipitation)],
      ]
      return [
        {
          title: 'Chance of precipitation',
          description: `Hourly chance of precipitation for the ${span}, ${rangeText(chance, '%')}.`,
          option: base(hourlyFrame(ctx, '%', rows, { yMin: 0, yMax: 100 }), [line('Chance', chance, 'solid', CHART.data)]),
          legend: [],
        },
        {
          title: 'Precipitation amount',
          description: `Hourly precipitation for the ${span}, ${rangeText(amount, p, 1)} per hour.`,
          option: base(hourlyFrame(ctx, p, rows, { yMin: 0 }), [bars('Amount', amount)]),
          legend: [],
        },
      ]
    }
    case 'wind': {
      const speed = convert(hours.map((h) => h.windSpeed), (v) => convertWind(v, units.wind))
      const gusts = convert(hours.map((h) => h.windGusts), (v) => convertWind(v, units.wind))
      const frame = hourlyFrame(
        ctx,
        w,
        (h) => [
          ['Wind', `${formatWind(h.windSpeed, units.wind)}${h.windDirection === null ? '' : ` from ${compassPoint(h.windDirection)}`}`],
          ['Gusts', formatWind(h.windGusts, units.wind)],
        ],
        { yMin: 0 },
      )
      return [
        {
          title: 'Wind at 10 m',
          description: `Hourly wind speed for the ${span}, ${rangeText(speed, w)}; gusts ${rangeText(gusts, w)}, shown dashed.`,
          option: base(frame, [line('Wind', speed, 'solid', CHART.data), line('Gusts', gusts, 'dashed', CHART.secondary)]),
          legend: [
            { label: 'Wind', color: CHART.data, style: 'solid' },
            { label: 'Gusts', color: CHART.secondary, style: 'dashed' },
          ],
        },
      ]
    }
    case 'humidity': {
      const humidity = hours.map((h) => h.humidity)
      const cloud = hours.map((h) => h.cloudCover)
      const frame = hourlyFrame(
        ctx,
        '%',
        (h) => [
          ['Humidity', formatPercent(h.humidity)],
          ['Cloud cover', formatPercent(h.cloudCover)],
        ],
        { yMin: 0, yMax: 100 },
      )
      return [
        {
          title: 'Humidity and cloud cover',
          description: `Hourly relative humidity for the ${span}, ${rangeText(humidity, '%')}; cloud cover ${rangeText(cloud, '%')}, shown dashed.`,
          option: base(frame, [line('Humidity', humidity, 'solid', CHART.data), line('Cloud cover', cloud, 'dashed', CHART.secondary)]),
          legend: [
            { label: 'Relative humidity', color: CHART.data, style: 'solid' },
            { label: 'Cloud cover', color: CHART.secondary, style: 'dashed' },
          ],
        },
      ]
    }
    case 'uv': {
      const uv = convert(hours.map((h) => h.uvIndex), (v) => v)
      const frame = hourlyFrame(ctx, 'UV', (h) => [['UV index', formatUv(h.uvIndex)], ['Category', uvCategory(h.uvIndex)]], {
        yMin: 0,
      })
      const option = base(frame, [
        {
          ...bars('UV index', uv),
          // WHO exposure categories as faint references, labelled in text.
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: CHART.lineStrong, type: 'dashed', width: 1 },
            label: { color: CHART.text2, fontSize: 10, position: 'insideEndTop', backgroundColor: CHART.ink, padding: [1, 4] },
            data: UV_BANDS.filter((b) => b.from > 0).map((b) => ({ yAxis: b.from, label: { formatter: `${b.label} ${b.from}+` } })),
          },
        },
      ])
      return [
        {
          title: 'UV index',
          description: `Hourly UV index for the ${span}, ${rangeText(uv, '')}. Dashed lines mark the WHO moderate, high, very high and extreme categories.`,
          option,
          legend: [],
        },
      ]
    }
  }
}

const UV_BANDS = [
  { from: 0, label: 'Low' },
  { from: 3, label: 'Moderate' },
  { from: 6, label: 'High' },
  { from: 8, label: 'Very high' },
  { from: 11, label: 'Extreme' },
]

/** WHO UV exposure category. */
export function uvCategory(value: number | null): string {
  if (value === null) return NO_DATA
  const rounded = Math.round(value)
  return [...UV_BANDS].reverse().find((b) => rounded >= b.from)?.label ?? 'Low'
}

// -------------------------------------------------------------------- daily

interface DailyContext {
  days: DailyPoint[]
  timeZone: string
  units: UnitPreferences
}

function dailyFrame(ctx: DailyContext, unit: string, rows: (d: DailyPoint) => Row[], extra: Partial<Frame> = {}): Frame {
  const { days, timeZone } = ctx
  return {
    categories: days.map((d) => formatDay(d.date, timeZone).replace(/ \w+$/, '')),
    showLabel: (i) => days.length <= 8 || i % 2 === 0,
    tooltip: (i) => {
      const lower = i >= LOWER_CONFIDENCE_FROM_DAY
      return tooltipHtml(formatDay(days[i].date, timeZone) + (lower ? ' · lower confidence' : ''), rows(days[i]))
    },
    unit,
    ...extra,
  }
}

/** Shades the days from LOWER_CONFIDENCE_FROM_DAY on, labelled, so the horizon is visible. */
function confidenceArea(count: number) {
  if (count <= LOWER_CONFIDENCE_FROM_DAY) return undefined
  return {
    silent: true,
    itemStyle: { color: CHART.wash },
    label: { color: CHART.text3, fontSize: 10, position: 'insideTop', formatter: 'Lower confidence' },
    data: [[{ xAxis: LOWER_CONFIDENCE_FROM_DAY }, { xAxis: count - 1 }]],
  }
}

export function dailyCharts(metric: DailyMetric, ctx: DailyContext): ChartSpec[] {
  const { days, units } = ctx
  const n = days.length
  const t = UNIT_LABELS.temperature[units.temperature]
  const w = UNIT_LABELS.wind[units.wind]
  const p = UNIT_LABELS.precipitation[units.precipitation]
  const area = confidenceArea(n)
  const horizon = n > LOWER_CONFIDENCE_FROM_DAY ? ` Days ${LOWER_CONFIDENCE_FROM_DAY + 1} to ${n} are shaded as lower confidence.` : ''

  switch (metric) {
    case 'temperature': {
      const hi = convert(days.map((d) => d.temperatureMax), (v) => convertTemperature(v, units.temperature))
      const lo = convert(days.map((d) => d.temperatureMin), (v) => convertTemperature(v, units.temperature))
      // Floating bars: an invisible base at the low, the visible part spans low to high.
      const spans = hi.map((h, i) => (h === null || lo[i] === null ? null : Math.round((h - (lo[i] as number)) * 10) / 10))
      const base_ = lo.map((l, i) => (spans[i] === null ? null : l))
      const frame = dailyFrame(
        ctx,
        t,
        (d) => [
          ['High', formatTemperature(d.temperatureMax, units.temperature)],
          ['Low', formatTemperature(d.temperatureMin, units.temperature)],
        ],
        { scale: true },
      )
      return [
        {
          title: 'Daily high and low',
          description: `Daily temperature range for ${n} days: highs ${rangeText(hi, t)}, lows ${rangeText(lo, t)}.${horizon}`,
          option: base(frame, [
            { type: 'bar', data: base_, stack: 'range', stackStrategy: 'all', itemStyle: { color: 'transparent' }, emphasis: { disabled: true }, silent: true, markArea: area },
            { ...bars('Range', spans), stack: 'range', stackStrategy: 'all', itemStyle: { color: CHART.data, borderRadius: 2 } },
          ]),
          legend: [],
        },
      ]
    }
    case 'precipitation': {
      const sum = convert(days.map((d) => d.precipitationSum), (v) => convertPrecipitation(v, units.precipitation), 2)
      const chance = days.map((d) => d.precipitationProbabilityMax)
      const rows = (d: DailyPoint): Row[] => [
        ['Total', formatPrecipitation(d.precipitationSum, units.precipitation)],
        ['Max chance', formatPercent(d.precipitationProbabilityMax)],
        ['Hours with precipitation', d.precipitationHours === null ? NO_DATA : `${Math.round(d.precipitationHours)} h`],
      ]
      return [
        {
          title: 'Daily precipitation total',
          description: `Daily precipitation for ${n} days, ${rangeText(sum, p, 1)} per day.${horizon}`,
          option: base(dailyFrame(ctx, p, rows, { yMin: 0 }), [{ ...bars('Total', sum), markArea: area }]),
          legend: [],
        },
        {
          title: 'Highest chance of precipitation',
          description: `Highest hourly chance of precipitation each day, ${rangeText(chance, '%')}.${horizon}`,
          option: base(dailyFrame(ctx, '%', rows, { yMin: 0, yMax: 100 }), [{ ...line('Max chance', chance, 'solid', CHART.data), symbol: 'circle', symbolSize: 5, markArea: area }]),
          legend: [],
        },
      ]
    }
    case 'wind': {
      const speed = convert(days.map((d) => d.windSpeedMax), (v) => convertWind(v, units.wind))
      const gusts = convert(days.map((d) => d.windGustsMax), (v) => convertWind(v, units.wind))
      const frame = dailyFrame(
        ctx,
        w,
        (d) => [
          ['Max wind', formatWind(d.windSpeedMax, units.wind)],
          ['Max gusts', formatWind(d.windGustsMax, units.wind)],
          ['Mostly from', compassPoint(d.windDirectionDominant)],
        ],
        { yMin: 0 },
      )
      return [
        {
          title: 'Daily maximum wind',
          description: `Daily maximum wind for ${n} days, ${rangeText(speed, w)}; gusts ${rangeText(gusts, w)}, shown dashed.${horizon}`,
          option: base(frame, [
            { ...line('Max wind', speed, 'solid', CHART.data), symbol: 'circle', symbolSize: 5, markArea: area },
            { ...line('Max gusts', gusts, 'dashed', CHART.secondary), symbol: 'circle', symbolSize: 5 },
          ]),
          legend: [
            { label: 'Max wind', color: CHART.data, style: 'solid' },
            { label: 'Max gusts', color: CHART.secondary, style: 'dashed' },
          ],
        },
      ]
    }
  }
}
