import type { ReactNode } from 'react'
import { Segmented } from '../../components/Segmented'
import { DirectionArrow, SkyIcon } from '../../components/weatherIcons'
import { scrollRegion } from '../../components/scrollRegion'
import type { SecondOpinionHour } from '../../types/marine'
import type { DailyPoint, HourlyPoint } from '../../types/weather'
import { formatHour, relativeDay } from '../../utils/time'
import {
  NO_DATA,
  UNIT_LABELS,
  compassPoint,
  convertWaveHeight,
  formatPrecipitation,
  formatTemperature,
  formatWind,
  waveUnit,
  type UnitPreferences,
} from '../../utils/units'
import { hourColumns } from '../../utils/hourColumns'
import { isDaylight } from '../../utils/sun'
import { STATUS_TEXT, type FishingLimits, type HourCheck, type HourStatus, type TideTurn } from './fishingRules'
import styles from '../../components/HourGrid.module.css'

export type GridStep = 1 | 3

/** Outside the limits for no other reason than the dark. */
const onlyDark = (c: HourCheck) => c.status === 'outside' && c.reasons.every((r) => r.kind === 'dark')

/** Worst first: a column standing for several hours shows the worst of them. Wind or sea outranks the dark. */
const STATUS_RANK: Record<HourStatus, number> = { warning: 4, outside: 3, unknown: 1, within: 0 }
const rank = (c: HourCheck) => (onlyDark(c) ? 2 : STATUS_RANK[c.status])

/** Shading steps, in km/h and m: brighter cells are stronger. */
const WIND_STEPS = [10, 20, 30, 40]
const GUST_STEPS = [15, 30, 45, 60]
const WAVE_STEPS = [0.5, 1, 1.5, 2.5]

function level(value: number | null, steps: number[]): number {
  return value === null ? 0 : steps.filter((s) => value >= s).length
}

function shortStatus(check: HourCheck): string {
  if (check.status === 'within') return 'Yes'
  if (check.status === 'warning') return 'SAWS'
  if (check.status === 'unknown') return '?'
  return onlyDark(check) ? 'Dark' : 'No'
}

interface Column {
  /** Index into checks of the hour the column shows. */
  index: number
  check: HourCheck
  /** The worst check of the hours the column stands for. */
  worst: HourCheck
  hours: number
  day: string
  time: string
  label: string
  /** Waves and period the limits were checked against: open sea, else the coast. */
  wave: number | null
  waveFrom: number | null
  period: number | null
  weather: HourlyPoint | undefined
  opinion: SecondOpinionHour | undefined
  tides: TideTurn[]
  daylight: boolean
}

interface Props {
  checks: HourCheck[]
  weather: HourlyPoint[]
  daily: DailyPoint[]
  opinion: SecondOpinionHour[] | null
  tides: TideTurn[]
  limits: FishingLimits
  units: UnitPreferences
  timeZone: string
  now: Date
  step: GridStep
  onStep: (step: GridStep) => void
  selected: number
  onSelect: (index: number) => void
}

/** Hours across, one row per quantity: the sea forecast at a glance, Windfinder-style. */
export function SeaGrid(props: Props) {
  const { checks, weather, daily, opinion, tides, limits, units, timeZone: tz, now, step, onStep, selected, onSelect } = props
  const byTime = new Map(weather.map((w) => [w.time.getTime(), w]))
  const opinionByTime = new Map((opinion ?? []).map((o) => [o.time.getTime(), o]))

  const columns: Column[] = []
  for (const { start: index, end: stop } of hourColumns(checks.map((c) => c.hour.time), step, tz)) {
    const check = checks[index]
    const span = checks.slice(index, stop)
    const worst = span.reduce((a, b) => (rank(b) > rank(a) ? b : a))
    const t = check.hour.time.getTime()
    const end = t + span.length * 3_600_000
    const day = relativeDay(check.hour.time, tz, now)
    const time = formatHour(check.hour.time, tz, units.clock)
    const open = typeof check.open === 'object' ? check.open : null
    columns.push({
      index,
      check,
      worst,
      hours: span.length,
      day,
      time,
      label:
        span.length > 1
          ? `${day} ${time} to ${formatHour(new Date(end), tz, units.clock)}: ${STATUS_TEXT[worst.status]}`
          : `${day} ${time}: ${STATUS_TEXT[worst.status]}`,
      wave: open ? open.waveHeight : check.hour.waveHeight,
      waveFrom: open ? open.waveDirection : check.hour.waveDirection,
      period: open ? open.wavePeriod : check.hour.wavePeriod,
      weather: byTime.get(t),
      opinion: opinionByTime.get(t),
      tides: tides.filter((x) => x.time.getTime() >= t && x.time.getTime() < end),
      daylight: isDaylight(check.hour.time, daily) ?? true,
    })
  }

  const days: { label: string; span: number }[] = []
  for (const c of columns) {
    if (days.at(-1)?.label === c.day) days.at(-1)!.span++
    else days.push({ label: c.day, span: 1 })
  }

  const isSelected = (c: Column) => selected >= c.index && selected < c.index + c.hours
  const wind = UNIT_LABELS.wind[units.wind]
  const waveNum = (m: number | null) => (m === null ? NO_DATA : convertWaveHeight(m, units).toFixed(1))
  const over = (value: number | null, limit: number) => value !== null && value > limit

  const row = (label: ReactNode, cell: (c: Column) => ReactNode, cellProps?: (c: Column) => Record<string, unknown>) => (
    <tr>
      <th scope="row" className={styles.label}>
        {label}
      </th>
      {columns.map((c) => (
        <td key={c.index} className={styles.cell} data-selected={isSelected(c) || undefined} {...cellProps?.(c)}>
          {cell(c)}
        </td>
      ))}
    </tr>
  )

  const hidden = (text: string) => <span className="visually-hidden">{text}</span>
  const overText = (on: boolean) => (on ? hidden(', over your limit') : null)

  if (columns.length === 0) {
    return <p className={styles.empty}>No forecast hours to show.</p>
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.tools}>
        <Segmented<'1' | '3'>
          label="Hours per column"
          options={[
            { id: '1', label: '1 h' },
            { id: '3', label: '3 h' },
          ]}
          value={String(step) as '1' | '3'}
          onChange={(v) => onStep(Number(v) as GridStep)}
        />
      </div>
      <div className={styles.scroll} {...scrollRegion('Sea forecast grid, hours across')}>
        <table className={styles.grid}>
          <caption className="visually-hidden">
            Sea forecast by hour: wind, waves, tide and weather, with each hour checked against your limits
          </caption>
          <thead>
            <tr>
              <td className={styles.corner} />
              {days.map((d) => (
                <th key={d.label} scope="colgroup" colSpan={d.span} className={styles.day}>
                  {d.label}
                </th>
              ))}
            </tr>
            <tr>
              <th scope="row" className={styles.label}>
                Time
              </th>
              {columns.map((c) => (
                <th key={c.index} scope="col" className={styles.timeHead}>
                  <button
                    type="button"
                    className={styles.time}
                    aria-pressed={isSelected(c)}
                    aria-label={c.label}
                    onClick={() => onSelect(c.index)}
                  >
                    {c.time.replace(/:00$/, '')}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {row(
              'Your limits',
              (c) => shortStatus(c.worst),
              (c) => ({ 'data-status': onlyDark(c.worst) ? 'dark' : c.worst.status, className: `${styles.cell} ${styles.status}` }),
            )}
            {row('Sky', (c) =>
              c.weather?.weatherCode == null ? NO_DATA : <SkyIcon code={c.weather.weatherCode} day={c.daylight} />,
            )}
            {row(
              <>Wind {wind}</>,
              (c) => (
                <span className={styles.value}>
                  {c.check.hour.windDirection !== null && <DirectionArrow from={c.check.hour.windDirection} />}
                  {formatWind(c.check.hour.wind, units.wind, false)}
                  {c.check.hour.windDirection !== null && hidden(` from ${compassPoint(c.check.hour.windDirection)}`)}
                  {overText(over(c.check.hour.wind, limits.wind))}
                </span>
              ),
              (c) => ({ 'data-level': level(c.check.hour.wind, WIND_STEPS), 'data-over': over(c.check.hour.wind, limits.wind) || undefined }),
            )}
            {row(
              <>Gusts {wind}</>,
              (c) => (
                <>
                  {formatWind(c.check.hour.gusts, units.wind, false)}
                  {overText(over(c.check.hour.gusts, limits.gusts))}
                </>
              ),
              (c) => ({ 'data-level': level(c.check.hour.gusts, GUST_STEPS), 'data-over': over(c.check.hour.gusts, limits.gusts) || undefined }),
            )}
            {row(
              <>
                Waves {waveUnit(units)}
                <span className={styles.sub}>open sea ≤{limits.rangeKm} km</span>
              </>,
              (c) => (
                <span className={styles.value}>
                  {c.waveFrom !== null && <DirectionArrow from={c.waveFrom} />}
                  {waveNum(c.wave)}
                  {c.waveFrom !== null && hidden(` from ${compassPoint(c.waveFrom)}`)}
                  {overText(over(c.wave, limits.waveHeight))}
                </span>
              ),
              (c) => ({ 'data-level': level(c.wave, WAVE_STEPS), 'data-over': over(c.wave, limits.waveHeight) || undefined }),
            )}
            {row(
              'Period s',
              (c) => (
                <>
                  {c.period === null ? NO_DATA : c.period.toFixed(0)}
                  {limits.minPeriod > 0 && c.period !== null && c.period < limits.minPeriod && hidden(', shorter than your limit')}
                </>
              ),
              (c) => ({
                'data-quiet': true,
                'data-over': (limits.minPeriod > 0 && c.period !== null && c.period < limits.minPeriod) || undefined,
              }),
            )}
            {row(
              <>Swell {waveUnit(units)}</>,
              (c) => (
                <span className={styles.value}>
                  {c.check.hour.swellDirection !== null && <DirectionArrow from={c.check.hour.swellDirection} />}
                  {waveNum(c.check.hour.swellHeight)}
                  {c.check.hour.swellDirection !== null && hidden(` from ${compassPoint(c.check.hour.swellDirection)}`)}
                </span>
              ),
              () => ({ 'data-quiet': true }),
            )}
            {opinion &&
              row(
                <>
                  WW3 {waveUnit(units)}
                  <span className={styles.sub}>second opinion</span>
                </>,
                (c) => waveNum(c.opinion?.waveHeight ?? null),
                () => ({ 'data-faint': true }),
              )}
            {row(
              'Tide',
              (c) =>
                c.tides.length === 0
                  ? ''
                  : c.tides.map((x) => (
                      <span key={x.time.getTime()} className={styles.tide}>
                        {x.kind === 'high' ? 'High' : 'Low'} {formatHour(x.time, tz, units.clock)}
                      </span>
                    )),
              () => ({ 'data-tide': true }),
            )}
            {row(
              <>Air {UNIT_LABELS.temperature[units.temperature]}</>,
              (c) => formatTemperature(c.weather?.temperature ?? null, units.temperature, false),
              () => ({ 'data-quiet': true }),
            )}
            {row(
              <>Rain {UNIT_LABELS.precipitation[units.precipitation]}</>,
              (c) => formatPrecipitation(c.weather?.precipitation ?? null, units.precipitation, false),
              () => ({ 'data-faint': true }),
            )}
          </tbody>
        </table>
      </div>
      <ul className={styles.key} aria-label="How to read the grid">
        <li>Brighter blue: stronger</li>
        <li>
          <span className={styles.overMark} aria-hidden="true" /> Over your limit
        </li>
        <li>Arrows point where wind and waves are heading</li>
        {step === 3 && <li>Each column’s limits mark covers every hour up to the next column</li>}
        <li>Select a time for that hour’s details</li>
      </ul>
    </div>
  )
}
