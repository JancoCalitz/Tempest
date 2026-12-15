import { useState, type ReactNode } from 'react'
import { Card } from '../../components/Card'
import { Segmented } from '../../components/Segmented'
import { DirectionArrow, SkyIcon } from '../../components/weatherIcons'
import { scrollRegion } from '../../components/scrollRegion'
import type { DailyPoint, HourlyPoint } from '../../types/weather'
import { formatHour, relativeDay } from '../../utils/time'
import {
  NO_DATA,
  UNIT_LABELS,
  compassPoint,
  formatPercent,
  formatPrecipitation,
  formatTemperature,
  formatWind,
  type UnitPreferences,
} from '../../utils/units'
import styles from '../../components/HourGrid.module.css'

type Step = 1 | 3

/** Shading steps: brighter cells are stronger (km/h, %). */
const WIND_STEPS = [10, 20, 30, 40]
const GUST_STEPS = [15, 30, 45, 60]
const CHANCE_STEPS = [20, 40, 60, 80]

const hourFormats = new Map<string, Intl.DateTimeFormat>()
function localHour(d: Date, timeZone: string): number {
  let f = hourFormats.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone })
    hourFormats.set(timeZone, f)
  }
  return Number(f.format(d))
}

function level(value: number | null, steps: number[]): number {
  return value === null ? 0 : steps.filter((s) => value >= s).length
}

function isDay(t: Date, days: DailyPoint[]): boolean {
  const day = days.filter((d) => d.date.getTime() <= t.getTime()).at(-1)
  if (!day?.sunrise || !day.sunset) return true
  const mid = t.getTime() + 1_800_000
  return mid >= day.sunrise.getTime() && mid < day.sunset.getTime()
}

interface Props {
  heading: string
  /** May run past `show`, so the last 3 h column has all its hours to add up. */
  hours: HourlyPoint[]
  /** How many of the hours to show. */
  show?: number
  daily: DailyPoint[]
  units: UnitPreferences
  timeZone: string
  now: Date
}

/** The next hours across, one row per variable: the forecast at a glance. */
export function WeatherGrid({ heading, hours, show = hours.length, daily, units, timeZone: tz, now }: Props) {
  const [step, setStep] = useState<Step>(3)
  // In the 3 h view each column shows its hour; rain adds up over the three hours it stands for.
  const columns = hours
    .map((h, i) => ({ h, i }))
    .filter(({ h, i }) => i < show && (step === 1 || localHour(h.time, tz) % 3 === 0))
    .map(({ h, i }) => {
      const span = hours.slice(i, i + step)
      const rain = span.map((x) => x.precipitation)
      const chance = span.map((x) => x.precipitationProbability)
      const whole = span.length === step
      return {
        h,
        day: relativeDay(h.time, tz, now),
        rain: !whole || rain.some((v) => v === null) ? null : rain.reduce<number>((a, v) => a + (v ?? 0), 0),
        chance: !whole || chance.some((v) => v === null) ? null : Math.max(...(chance as number[])),
        daylight: isDay(h.time, daily),
      }
    })
  const days: { label: string; span: number }[] = []
  for (const c of columns) {
    if (days.at(-1)?.label === c.day) days.at(-1)!.span++
    else days.push({ label: c.day, span: 1 })
  }
  const windUnit = UNIT_LABELS.wind[units.wind]
  const hidden = (text: string) => <span className="visually-hidden">{text}</span>

  const row = (label: ReactNode, cell: (c: (typeof columns)[number]) => ReactNode, props?: (c: (typeof columns)[number]) => Record<string, unknown>) => (
    <tr>
      <th scope="row" className={styles.label}>
        {label}
      </th>
      {columns.map((c) => (
        <td key={c.h.time.getTime()} className={styles.cell} {...props?.(c)}>
          {cell(c)}
        </td>
      ))}
    </tr>
  )

  if (columns.length === 0)
    return (
      <Card heading={heading}>
        <p className={styles.empty}>No forecast hours to show.</p>
      </Card>
    )

  return (
    <Card
      heading={heading}
      actions={
        <Segmented<'1' | '3'>
          label="Hours per column"
          options={[
            { id: '1', label: '1 h' },
            { id: '3', label: '3 h' },
          ]}
          value={String(step) as '1' | '3'}
          onChange={(v) => setStep(Number(v) as Step)}
        />
      }
    >
      <div className={styles.scroll} {...scrollRegion('Hourly forecast grid, hours across')}>
        <table className={styles.grid}>
          <caption className="visually-hidden">Hourly forecast: sky, temperature, rain and wind</caption>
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
                <th key={c.h.time.getTime()} scope="col" className={styles.timeHead}>
                  <span className={styles.timeText}>{formatHour(c.h.time, tz, units.clock).replace(/:00$/, '')}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {row('Sky', (c) => (c.h.weatherCode === null ? NO_DATA : <SkyIcon code={c.h.weatherCode} day={c.daylight} />), () => ({
              'data-quiet': true,
            }))}
            {row(
              <>Temperature {UNIT_LABELS.temperature[units.temperature]}</>,
              (c) => <span className={styles.temp}>{formatTemperature(c.h.temperature, units.temperature, false)}</span>,
              () => ({ 'data-quiet': true }),
            )}
            {row('Feels like', (c) => formatTemperature(c.h.apparentTemperature, units.temperature, false), () => ({
              'data-faint': true,
            }))}
            {row(
              'Rain chance %',
              (c) => (c.chance === null ? NO_DATA : formatPercent(c.chance).replace('%', '')),
              (c) => ({ 'data-level': level(c.chance, CHANCE_STEPS) }),
            )}
            {row(
              <>
                Rain {UNIT_LABELS.precipitation[units.precipitation]}
                {step === 3 && <span className={styles.sub}>total over 3 h</span>}
              </>,
              (c) => formatPrecipitation(c.rain, units.precipitation, false),
              () => ({ 'data-quiet': true }),
            )}
            {row(
              <>Wind {windUnit}</>,
              (c) => (
                <span className={styles.value}>
                  {c.h.windDirection !== null && <DirectionArrow from={c.h.windDirection} />}
                  {formatWind(c.h.windSpeed, units.wind, false)}
                  {c.h.windDirection !== null && hidden(` from ${compassPoint(c.h.windDirection)}`)}
                </span>
              ),
              (c) => ({ 'data-level': level(c.h.windSpeed, WIND_STEPS) }),
            )}
            {row(
              <>Gusts {windUnit}</>,
              (c) => formatWind(c.h.windGusts, units.wind, false),
              (c) => ({ 'data-level': level(c.h.windGusts, GUST_STEPS) }),
            )}
          </tbody>
        </table>
      </div>
      <ul className={styles.key} aria-label="How to read the grid">
        <li>Brighter blue: more likely rain, or stronger wind</li>
        <li>Arrows point where the wind is heading</li>
      </ul>
    </Card>
  )
}
