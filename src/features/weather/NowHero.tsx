import { useUnits } from '../../app/unitsContext'
import { DirectionArrow, SkyIcon } from '../../components/weatherIcons'
import type { Forecast } from '../../types/weather'
import { upcomingHours } from '../../utils/forecast'
import { formatLatLon } from '../../utils/geo'
import { sunText } from '../../utils/sun'
import { formatClock } from '../../utils/time'
import {
  NO_DATA,
  UNIT_LABELS,
  compassPoint,
  formatDuration,
  formatPercent,
  formatPressure,
  formatTemperature,
  formatUv,
  formatVisibility,
  formatWind,
} from '../../utils/units'
import { describeWeather } from '../../utils/weatherCodes'
import { uvCategory } from '../charts/forecastCharts'
import styles from './NowHero.module.css'

/**
 * The current hour at a glance: the big reading first, then every other
 * value in a compact grid. Labelled as a model estimate, not a station.
 */
export function NowHero({ forecast, now, compact = false }: { forecast: Forecast; now: Date; compact?: boolean }) {
  const { units } = useUnits()
  const tz = forecast.timezone
  const c = forecast.current
  const today = forecast.daily[0]
  const hour = upcomingHours(forecast.hourly, now, 1)[0]
  const clock = (d: Date | null | undefined) => (d ? formatClock(d, tz, units.clock) : NO_DATA)
  const t = (v: number | null | undefined) => formatTemperature(v ?? null, units.temperature)

  const facts: [string, React.ReactNode][] = [
    [
      'Wind',
      c.windSpeed === null ? (
        NO_DATA
      ) : (
        <span className={styles.wind}>
          {c.windDirection !== null && <DirectionArrow from={c.windDirection} size={12} />}
          {formatWind(c.windSpeed, units.wind)}
          {c.windDirection !== null && ` from ${compassPoint(c.windDirection)}`}
        </span>
      ),
    ],
    ['Gusts', formatWind(c.windGusts, units.wind)],
    ['Humidity', formatPercent(c.humidity)],
    ['Dew point', t(hour?.dewPoint)],
    ['Pressure (sea level)', formatPressure(c.pressure)],
    ['Cloud cover', formatPercent(c.cloudCover)],
    ...(compact
      ? ([['UV index, today’s max', formatUv(today?.uvIndexMax ?? null)]] as [string, React.ReactNode][])
      : ([
          ['Visibility', formatVisibility(hour?.visibility ?? null, units)],
          ['UV index now', hour ? `${formatUv(hour.uvIndex)} · ${uvCategory(hour.uvIndex)}` : NO_DATA],
        ] as [string, React.ReactNode][])),
    ['Sunrise', sunText(today, 'sunrise', clock)],
    ['Sunset', sunText(today, 'sunset', clock)],
    ...(compact ? [] : ([['Daylight', formatDuration(today?.daylightDuration ?? null)]] as [string, React.ReactNode][])),
  ]

  return (
    <div className={styles.hero}>
      <div className={styles.main}>
        <span className={styles.icon}>
          <SkyIcon code={c.weatherCode} day={c.isDay ?? true} size={44} />
        </span>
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
        <div className={styles.summary}>
          <p className={styles.condition}>{describeWeather(c.weatherCode)}</p>
          <p className={styles.sub}>Feels like {t(c.apparentTemperature)}</p>
          {today && (
            <p className={styles.sub}>
              Today {t(today.temperatureMax)} / {t(today.temperatureMin)}
              {today.precipitationProbabilityMax !== null && <> · rain chance {formatPercent(today.precipitationProbabilityMax)}</>}
            </p>
          )}
        </div>
      </div>
      <dl className={styles.facts}>
        {facts.map(([label, value]) => (
          <div key={label} className={styles.fact}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.meta}>
        Valid {clock(c.time)} local time ({forecast.timezoneAbbreviation}). Model estimate for the grid point at{' '}
        {formatLatLon({ lat: forecast.gridLat, lon: forecast.gridLon })}
        {forecast.elevation === null ? '' : `, ${Math.round(forecast.elevation)} m`}, not a station reading.
      </p>
    </div>
  )
}
