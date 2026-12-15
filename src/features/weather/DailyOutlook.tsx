import { DirectionArrow, SkyIcon } from '../../components/weatherIcons'
import type { DailyPoint } from '../../types/weather'
import { LOWER_CONFIDENCE_FROM_DAY } from '../../utils/forecast'
import { relativeDay } from '../../utils/time'
import {
  NO_DATA,
  compassPoint,
  formatPercent,
  formatPrecipitation,
  formatTemperature,
  formatWind,
  type UnitPreferences,
} from '../../utils/units'
import { describeWeather } from '../../utils/weatherCodes'
import styles from './DailyOutlook.module.css'

interface Props {
  days: DailyPoint[]
  units: UnitPreferences
  timeZone: string
  now: Date
}

/**
 * One row per day: sky, rain, the low-to-high temperature bar and wind.
 * Every bar is drawn on the same scale (the coldest low to the warmest high
 * of all the days), with the numbers at both ends so it never needs decoding.
 */
export function DailyOutlook({ days, units, timeZone: tz, now }: Props) {
  const lows = days.map((d) => d.temperatureMin).filter((v): v is number => v !== null)
  const highs = days.map((d) => d.temperatureMax).filter((v): v is number => v !== null)
  const min = lows.length ? Math.min(...lows) : null
  const max = highs.length ? Math.max(...highs) : null
  const scale = min !== null && max !== null && max > min ? max - min : null
  const t = (v: number | null) => formatTemperature(v, units.temperature)

  if (days.length === 0) return <p className={styles.empty}>No days in this forecast.</p>

  const row = (d: DailyPoint) => {
    const hasBar = scale !== null && d.temperatureMin !== null && d.temperatureMax !== null
    const left = hasBar ? ((d.temperatureMin! - min!) / scale!) * 100 : 0
    const width = hasBar ? Math.max(2, ((d.temperatureMax! - d.temperatureMin!) / scale!) * 100) : 0
    return (
      <li key={d.date.getTime()} className={styles.row}>
        <span className={styles.day}>{relativeDay(d.date, tz, now)}</span>
        <span className={styles.sky}>
          <SkyIcon code={d.weatherCode} day size={22} />
          <span className={styles.condition}>{describeWeather(d.weatherCode)}</span>
        </span>
        <span className={styles.rain}>
          <span className={styles.chance}>
            {d.precipitationProbabilityMax === null ? NO_DATA : formatPercent(d.precipitationProbabilityMax)}
            <span className="visually-hidden"> chance of rain</span>
          </span>
          <span className={styles.amount}>{formatPrecipitation(d.precipitationSum, units.precipitation)}</span>
        </span>
        <span className={styles.temps}>
          <span className={styles.low}>
            <span className="visually-hidden">Low </span>
            {t(d.temperatureMin)}
          </span>
          <span className={styles.track} aria-hidden="true">
            {hasBar && <span className={styles.bar} style={{ left: `${left}%`, width: `${width}%` }} />}
          </span>
          <span className={styles.high}>
            <span className="visually-hidden">High </span>
            {t(d.temperatureMax)}
          </span>
        </span>
        <span className={styles.wind}>
          {d.windDirectionDominant !== null && <DirectionArrow from={d.windDirectionDominant} />}
          {formatWind(d.windSpeedMax, units.wind)}
          {d.windDirectionDominant !== null && (
            <span className="visually-hidden"> from {compassPoint(d.windDirectionDominant)}</span>
          )}
          <span className={styles.gust}>
            {' '}
            gusts {formatWind(d.windGustsMax, units.wind, false)}
          </span>
        </span>
      </li>
    )
  }

  const near = days.slice(0, LOWER_CONFIDENCE_FROM_DAY)
  const far = days.slice(LOWER_CONFIDENCE_FROM_DAY)
  return (
    <div className={styles.outlook}>
      <ol className={styles.list} aria-label="Day by day">
        {near.map(row)}
      </ol>
      {far.length > 0 && (
        <>
          <p className={styles.divider}>
            <span className={styles.dividerLabel}>
              Days {LOWER_CONFIDENCE_FROM_DAY + 1}–{LOWER_CONFIDENCE_FROM_DAY + far.length}: lower confidence
            </span>{' '}
            Treat these as broad guidance; they will change as the date approaches.
          </p>
          <ol className={`${styles.list} ${styles.far}`} aria-label="Days with lower confidence" start={LOWER_CONFIDENCE_FROM_DAY + 1}>
            {far.map(row)}
          </ol>
        </>
      )}
      {min !== null && max !== null && (
        <p className={styles.key}>
          Bars run from each day’s low to its high, on one scale for all {days.length} days ({t(min)} to {t(max)}).
          Rain is the highest hourly chance and the day’s total; wind is the strongest mean wind, from its main direction.
        </p>
      )}
    </div>
  )
}
