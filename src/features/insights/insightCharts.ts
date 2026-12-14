import { UNIT_LABELS, convertPrecipitation, convertTemperature, type UnitPreferences } from '../../utils/units'
import type { LegendItem } from '../charts/ChartFrame'
import { base, tooltipHtml, type ChartSpec } from '../charts/forecastCharts'
import { CHART } from '../charts/theme'
import { monthLabel, monthName, type MonthStat, type MonthlyNormal } from './climate'
import type { LeadScore } from './verification'

/** Converts a temperature difference (not a temperature): 1 °C of difference is 1.8 °F. */
export function convertTemperatureDelta(delta: number, unit: UnitPreferences['temperature']): number {
  return unit === 'f' ? delta * 1.8 : delta
}

const round = (v: number | null, digits = 1) => (v === null ? null : Number(v.toFixed(digits)))
/** "+1.2", "−0.8", or "0.0" when the value rounds to zero (never "−0.0"). */
export function signed(v: number, digits = 1): string {
  const r = Number(v.toFixed(digits))
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(digits)}`
}

function line(name: string, data: (number | null)[], color: string, style: 'solid' | 'dashed', symbol = 'circle') {
  return {
    name,
    type: 'line',
    data,
    connectNulls: false,
    symbol,
    symbolSize: 6,
    lineStyle: { width: 2, color, type: style },
    itemStyle: { color },
    emphasis: { disabled: true },
  }
}

const range = (values: (number | null)[]) => {
  const known = values.filter((v): v is number => v !== null)
  return known.length ? [Math.min(...known), Math.max(...known)] : null
}

/** Monthly temperature and precipitation as two charts (different units never share an axis). */
export function monthlyCharts(months: MonthStat[], normals: MonthlyNormal[] | null, units: UnitPreferences): ChartSpec[] {
  const t = UNIT_LABELS.temperature[units.temperature]
  const p = UNIT_LABELS.precipitation[units.precipitation]
  const pDigits = units.precipitation === 'in' ? 2 : 0
  const categories = months.map((m) => `${monthName(m.month)} ${String(m.year).slice(2)}`)
  const normalOf = (m: MonthStat) => (normals ? normals[m.month - 1] : null)

  const temp = months.map((m) => round(m.temperature === null ? null : convertTemperature(m.temperature, units.temperature)))
  const tempNormal = months.map((m) => {
    const n = normalOf(m)?.temperature ?? null
    return round(n === null ? null : convertTemperature(n, units.temperature))
  })
  const rain = months.map((m) => round(m.precipitation === null ? null : convertPrecipitation(m.precipitation, units.precipitation), pDigits))
  const rainNormal = months.map((m) => {
    const n = normalOf(m)?.precipitation ?? null
    return round(n === null ? null : convertPrecipitation(n, units.precipitation), pDigits)
  })

  const fmt = (v: number | null, unit: string, digits = 1) => (v === null ? '—' : `${v.toFixed(digits)} ${unit}`)
  const frame = (unit: string, rows: (i: number) => [string, string][], scale: boolean) => ({
    categories,
    showLabel: () => true,
    tooltip: (i: number) => tooltipHtml(monthLabel(months[i]), rows(i)),
    unit,
    scale,
    yMin: scale ? undefined : 0,
  })

  const tr = range(temp)
  const prr = range(rain)
  const legendNormal: LegendItem = { label: 'Average 1991–2020', color: CHART.secondary, style: 'dashed' }
  return [
    {
      title: 'Monthly mean temperature',
      description:
        `Monthly mean temperature for ${months.length} months, ${tr ? `from ${tr[0]} to ${tr[1]} ${t}` : 'no values'}.` +
        (normals ? ' The 1991–2020 average for each month is the dashed line.' : ''),
      option: base(
        frame(
          t,
          (i) => [
            ['Mean', fmt(temp[i], t)],
            ['Average 1991–2020', fmt(tempNormal[i], t)],
          ],
          true,
        ),
        [line('Mean', temp, CHART.data, 'solid'), ...(normals ? [line('Average 1991–2020', tempNormal, CHART.secondary, 'dashed', 'rect')] : [])],
      ),
      legend: normals ? [{ label: 'Monthly mean', color: CHART.data, style: 'solid' }, legendNormal] : [],
    },
    {
      title: 'Monthly precipitation',
      description:
        `Monthly precipitation totals for ${months.length} months, ${prr ? `from ${prr[0]} to ${prr[1]} ${p}` : 'no values'}.` +
        (normals ? ' The 1991–2020 average for each month is the dashed line.' : ''),
      option: base(
        frame(
          p,
          (i) => [
            ['Total', fmt(rain[i], p, pDigits)],
            ['Average 1991–2020', fmt(rainNormal[i], p, pDigits)],
          ],
          false,
        ),
        [
          {
            name: 'Total',
            type: 'bar',
            data: rain,
            barMaxWidth: 18,
            itemStyle: { color: CHART.data, borderRadius: [2, 2, 0, 0] },
            emphasis: { disabled: true },
          },
          ...(normals ? [line('Average 1991–2020', rainNormal, CHART.secondary, 'dashed', 'rect')] : []),
        ],
      ),
      legend: normals ? [{ label: 'Monthly total', color: CHART.data, style: 'bar' }, legendNormal] : [],
    },
  ]
}

/** Error by lead day: MAE and bias share one °C axis, as both are temperature differences. */
export function verificationChart(scores: LeadScore[], units: UnitPreferences): ChartSpec {
  const t = UNIT_LABELS.temperature[units.temperature]
  const conv = (v: number | null) => round(v === null ? null : convertTemperatureDelta(v, units.temperature), 2)
  const mae = scores.map((s) => conv(s.mae))
  const bias = scores.map((s) => conv(s.bias))
  const categories = scores.map((s) => (s.lead === 1 ? '1 day' : `${s.lead} days`))
  const option = base(
    {
      categories,
      showLabel: () => true,
      tooltip: (i) =>
        tooltipHtml(`Issued ${categories[i]} ahead`, [
          ['Mean absolute error', mae[i] === null ? '—' : `${mae[i]!.toFixed(2)} ${t}`],
          ['Bias', bias[i] === null ? '—' : `${signed(bias[i]!, 2)} ${t}`],
          ['Hours compared', String(scores[i].pairs)],
        ]),
      unit: t,
      scale: false,
    },
    [line('Mean absolute error', mae, CHART.data, 'solid'), line('Bias', bias, CHART.secondary, 'dashed', 'rect')],
  )
  const known = scores.filter((s) => s.mae !== null)
  const first = known[0]
  const last = known[known.length - 1]
  return {
    title: 'Temperature forecast error by lead time',
    description: first
      ? `Mean absolute error of hourly temperature forecasts, from ${conv(first.mae)} ${t} one day ahead to ${conv(last.mae)} ${t} at ${last.lead} days. Bias is the dashed line.`
      : 'No forecast and reanalysis hours could be paired.',
    option,
    legend: [
      { label: 'Mean absolute error', color: CHART.data, style: 'solid' },
      { label: 'Bias (forecast − ERA5)', color: CHART.secondary, style: 'dashed' },
    ],
  }
}
