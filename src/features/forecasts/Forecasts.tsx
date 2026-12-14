import { Fragment } from 'react'
import { useSelection } from '../../app/selectionContext'
import { useNow } from '../../app/useNow'
import { useUnits } from '../../app/unitsContext'
import { EmptyState } from '../../components/States'
import { WorkspaceMessage } from '../../components/WorkspaceMessage'
import type { DailyPoint, Forecast, HourlyPoint } from '../../types/weather'
import { LOWER_CONFIDENCE_FROM_DAY, splitByConfidence, upcomingHours } from '../../utils/forecast'
import { formatLatLon } from '../../utils/geo'
import { dayKey, formatClock, formatHour, relativeDay } from '../../utils/time'
import {
  NO_DATA,
  compassPoint,
  formatPercent,
  formatPrecipitation,
  formatTemperature,
  formatUv,
  formatWind,
  UNIT_LABELS,
} from '../../utils/units'
import { describeWeather } from '../../utils/weatherCodes'
import { placeLabel, placeSubtitle } from '../search/place'
import { SourceNote } from '../weather/SourceNote'
import { WeatherStatus } from '../weather/WeatherStatus'
import styles from './Forecasts.module.css'

/** Units go in column headers; cells stay numeric. */
function unitLabels(units: ReturnType<typeof useUnits>['units']) {
  return {
    t: UNIT_LABELS.temperature[units.temperature],
    w: UNIT_LABELS.wind[units.wind],
    p: UNIT_LABELS.precipitation[units.precipitation],
  }
}

/** Strips the trailing ° or % from a formatted value (the header carries the unit). */
function bare(value: string): string {
  return value.replace(/[°%]$/, '')
}

export function ForecastsWorkspace() {
  return (
    <WeatherStatus
      idle={
        <WorkspaceMessage>
          <EmptyState title="Choose a location">
            <p>
              Search for a place above, or select a point on the Explore globe, to see its hourly and
              16-day forecast in the location’s local time.
            </p>
          </EmptyState>
        </WorkspaceMessage>
      }
      wrap={(node) => <WorkspaceMessage>{node}</WorkspaceMessage>}
    >
      {(forecast) => <ForecastPage forecast={forecast} />}
    </WeatherStatus>
  )
}

function ForecastPage({ forecast }: { forecast: Forecast }) {
  const { selected } = useSelection()
  const now = useNow()
  const hours = upcomingHours(forecast.hourly, now, 48)
  const { nearTerm, extended } = splitByConfidence(forecast.daily)

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h2 className={styles.title}>{selected ? placeLabel(selected) : formatLatLon({ lat: forecast.gridLat, lon: forecast.gridLon })}</h2>
        <p className={styles.subtitle}>
          {selected && placeSubtitle(selected) ? `${placeSubtitle(selected)} · ` : ''}
          Times are local to this location ({forecast.timezoneAbbreviation}).
        </p>
      </header>

      <section aria-labelledby="hours-heading" className={styles.block}>
        <h3 id="hours-heading" className={styles.blockTitle}>
          Next 48 hours
        </h3>
        <div className={styles.scroll}>
          <HourlyTable forecast={forecast} hours={hours} now={now} />
        </div>
      </section>

      <section aria-labelledby="days-heading" className={styles.block}>
        <h3 id="days-heading" className={styles.blockTitle}>
          {forecast.daily.length}-day outlook
        </h3>
        <div className={styles.scroll}>
          <DailyTable forecast={forecast} nearTerm={nearTerm} extended={extended} now={now} />
        </div>
      </section>

      <SourceNote source={forecast.source} />
    </div>
  )
}

function HourlyTable({ forecast, hours, now }: { forecast: Forecast; hours: HourlyPoint[]; now: Date }) {
  const { units } = useUnits()
  const tz = forecast.timezone
  const u = unitLabels(units)

  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th scope="col">Time</th>
          <th scope="col">Conditions</th>
          <th scope="col" className={styles.num}>Temp {u.t}</th>
          <th scope="col" className={styles.num}>Chance of precip. %</th>
          <th scope="col" className={styles.num}>Precip. {u.p}</th>
          <th scope="col" className={styles.num}>Wind {u.w}</th>
        </tr>
      </thead>
      <tbody>
        {hours.map((h, i) => {
          const startsDay = i === 0 || dayKey(h.time, tz) !== dayKey(hours[i - 1].time, tz)
          return (
            <Fragment key={h.time.getTime()}>
              {startsDay && (
                <tr className={styles.dayRow}>
                  <th scope="rowgroup" colSpan={6}>
                    {relativeDay(h.time, tz, now)}
                  </th>
                </tr>
              )}
              <tr>
                <th scope="row" className={styles.time}>
                  {formatHour(h.time, tz, units.clock)}
                </th>
                <td>{describeWeather(h.weatherCode)}</td>
                <td className={styles.num}>{bare(formatTemperature(h.temperature, units.temperature, false))}</td>
                <td className={`${styles.num} ${styles.rain}`}>{bare(formatPercent(h.precipitationProbability))}</td>
                <td className={styles.num}>{formatPrecipitation(h.precipitation, units.precipitation, false)}</td>
                <td className={styles.num}>
                  {formatWind(h.windSpeed, units.wind, false)}
                  {h.windDirection === null ? '' : ` ${compassPoint(h.windDirection)}`}
                </td>
              </tr>
            </Fragment>
          )
        })}
      </tbody>
    </table>
  )
}

function DailyTable({
  forecast,
  nearTerm,
  extended,
  now,
}: {
  forecast: Forecast
  nearTerm: DailyPoint[]
  extended: DailyPoint[]
  now: Date
}) {
  const { units } = useUnits()
  const tz = forecast.timezone
  const u = unitLabels(units)
  const clock = (d: Date | null) => (d ? formatClock(d, tz, units.clock) : NO_DATA)

  const row = (d: DailyPoint) => (
    <tr key={d.date.getTime()}>
      <th scope="row" className={styles.time}>
        {relativeDay(d.date, tz, now)}
      </th>
      <td>{describeWeather(d.weatherCode)}</td>
      <td className={styles.num}>{bare(formatTemperature(d.temperatureMax, units.temperature, false))}</td>
      <td className={`${styles.num} ${styles.low}`}>{bare(formatTemperature(d.temperatureMin, units.temperature, false))}</td>
      <td className={`${styles.num} ${styles.rain}`}>{bare(formatPercent(d.precipitationProbabilityMax))}</td>
      <td className={styles.num}>{formatPrecipitation(d.precipitationSum, units.precipitation, false)}</td>
      <td className={styles.num}>
        {formatWind(d.windSpeedMax, units.wind, false)} / {formatWind(d.windGustsMax, units.wind, false)}
      </td>
      <td className={styles.num}>{formatUv(d.uvIndexMax)}</td>
      <td className={styles.num}>{clock(d.sunrise)}</td>
      <td className={styles.num}>{clock(d.sunset)}</td>
    </tr>
  )

  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th scope="col">Day</th>
          <th scope="col">Conditions</th>
          <th scope="col" className={styles.num}>High {u.t}</th>
          <th scope="col" className={styles.num}>Low {u.t}</th>
          <th scope="col" className={styles.num}>Chance of precip. %</th>
          <th scope="col" className={styles.num}>Precip. total {u.p}</th>
          <th scope="col" className={styles.num}>Wind / gusts, max {u.w}</th>
          <th scope="col" className={styles.num}>UV max</th>
          <th scope="col" className={styles.num}>Sunrise</th>
          <th scope="col" className={styles.num}>Sunset</th>
        </tr>
      </thead>
      <tbody>{nearTerm.map(row)}</tbody>
      {extended.length > 0 && (
        <tbody className={styles.extended}>
          <tr className={styles.confidenceRow}>
            <th scope="rowgroup" colSpan={10}>
              <span className={styles.confidenceLabel}>
                Days {LOWER_CONFIDENCE_FROM_DAY + 1}–{LOWER_CONFIDENCE_FROM_DAY + extended.length}: lower
                confidence
              </span>
              <span className={styles.confidenceNote}>
                Forecast skill declines with lead time. Treat these days as broad guidance; values will
                change as the date approaches.
              </span>
            </th>
          </tr>
          {extended.map(row)}
        </tbody>
      )}
    </table>
  )
}
