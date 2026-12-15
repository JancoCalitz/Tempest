import { useNow } from '../../app/useNow'
import { useUnits } from '../../app/unitsContext'
import { SkyIcon } from '../../components/weatherIcons'
import type { DailyPoint, Forecast } from '../../types/weather'
import { relativeDay } from '../../utils/time'
import { formatPercent, formatTemperature } from '../../utils/units'
import { describeWeather } from '../../utils/weatherCodes'
import styles from './DailyList.module.css'

/** Compact day-by-day list: conditions, chance of precipitation, low and high. */
export function DailyList({ forecast, days }: { forecast: Forecast; days?: DailyPoint[] }) {
  const now = useNow()
  const { units } = useUnits()
  const list = days ?? forecast.daily

  return (
    <table className={styles.table}>
      {/* Headers for assistive tech only. The row collapses to zero height and the text is
          hidden per cell: hiding the whole <thead> still lets its row lay out and overflow. */}
      <thead className={styles.srHead}>
        <tr>
          {['Day', 'Conditions', 'Chance of precipitation', 'Low', 'High'].map((h) => (
            <th key={h} scope="col">
              <span className="visually-hidden">{h}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {list.map((d) => (
          <tr key={d.date.getTime()}>
            <th scope="row" className={styles.day}>
              {relativeDay(d.date, forecast.timezone, now)}
            </th>
            <td className={styles.conditions}>
              <span className={styles.sky}>
                {/* The words beside it carry the meaning. */}
                <span className={styles.icon} aria-hidden="true">
                  {d.weatherCode !== null && <SkyIcon code={d.weatherCode} day />}
                </span>
                {describeWeather(d.weatherCode)}
              </span>
            </td>
            <td className={styles.rain}>{formatPercent(d.precipitationProbabilityMax)}</td>
            <td className={styles.low}>{formatTemperature(d.temperatureMin, units.temperature, false)}</td>
            <td className={styles.high}>{formatTemperature(d.temperatureMax, units.temperature, false)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
