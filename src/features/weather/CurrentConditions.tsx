import { useUnits } from '../../app/unitsContext'
import type { Forecast } from '../../types/weather'
import { formatLatLon } from '../../utils/geo'
import { formatClock } from '../../utils/time'
import {
  compassPoint,
  formatPercent,
  formatPressure,
  formatTemperature,
  formatUv,
  formatWind,
  NO_DATA,
  UNIT_LABELS,
} from '../../utils/units'
import { describeWeather } from '../../utils/weatherCodes'
import { sunText } from '../../utils/sun'
import styles from './CurrentConditions.module.css'

/** Current conditions for the selected place, labelled as a model estimate. */
export function CurrentConditions({ forecast }: { forecast: Forecast }) {
  const { units } = useUnits()
  const { current: c, timezone, timezoneAbbreviation: tz } = forecast
  const today = forecast.daily[0]
  const clock = (d: Date | null | undefined) => (d ? formatClock(d, timezone, units.clock) : NO_DATA)

  const wind =
    c.windSpeed === null
      ? NO_DATA
      : `${formatWind(c.windSpeed, units.wind)}${c.windDirection === null ? '' : ` from ${compassPoint(c.windDirection)}`}`

  return (
    <div className={styles.current}>
      <div className={styles.headline}>
        <p className={styles.temperature}>
          {c.temperature === null ? (
            NO_DATA
          ) : (
            <>
              {formatTemperature(c.temperature, units.temperature, false).replace('°', '')}
              <span className={styles.unit}>{UNIT_LABELS.temperature[units.temperature]}</span>
            </>
          )}
        </p>
        <div>
          <p className={styles.description}>{describeWeather(c.weatherCode)}</p>
          <p className={styles.feels}>Feels like {formatTemperature(c.apparentTemperature, units.temperature)}</p>
        </div>
      </div>

      <dl className={styles.details}>
        <div>
          <dt>Wind</dt>
          <dd>{wind}</dd>
        </div>
        <div>
          <dt>Gusts</dt>
          <dd>{formatWind(c.windGusts, units.wind)}</dd>
        </div>
        <div>
          <dt>Humidity</dt>
          <dd>{formatPercent(c.humidity)}</dd>
        </div>
        <div>
          <dt>Cloud cover</dt>
          <dd>{formatPercent(c.cloudCover)}</dd>
        </div>
        <div>
          <dt>Pressure</dt>
          <dd>{formatPressure(c.pressure)}</dd>
        </div>
        <div>
          <dt>UV index, today’s max</dt>
          <dd>{formatUv(today?.uvIndexMax ?? null)}</dd>
        </div>
        <div>
          <dt>Sunrise</dt>
          <dd>{sunText(today, 'sunrise', clock)}</dd>
        </div>
        <div>
          <dt>Sunset</dt>
          <dd>{sunText(today, 'sunset', clock)}</dd>
        </div>
      </dl>

      <p className={styles.meta}>
        Valid {clock(c.time)} local time ({tz}). Model estimate for the grid point at{' '}
        {formatLatLon({ lat: forecast.gridLat, lon: forecast.gridLon })}
        {forecast.elevation === null ? '' : `, ${Math.round(forecast.elevation)} m`} — not a station reading.
      </p>
    </div>
  )
}
