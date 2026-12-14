import { Fragment, useMemo, useState } from 'react'
import { useSelection } from '../../app/selectionContext'
import { useNow } from '../../app/useNow'
import { useUnits } from '../../app/unitsContext'
import { Segmented } from '../../components/Segmented'
import { EmptyState } from '../../components/States'
import { WorkspaceMessage } from '../../components/WorkspaceMessage'
import type { DailyPoint, Forecast, HourlyPoint } from '../../types/weather'
import { LOWER_CONFIDENCE_FROM_DAY, splitByConfidence, upcomingHours } from '../../utils/forecast'
import { formatLatLon } from '../../utils/geo'
import { dayKey, formatClock, formatHour, relativeDay } from '../../utils/time'
import {
  NO_DATA,
  compassPoint,
  formatDuration,
  formatPercent,
  formatPrecipitation,
  formatPressure,
  formatTemperature,
  formatUv,
  formatVisibility,
  formatWind,
  UNIT_LABELS,
} from '../../utils/units'
import { describeWeather } from '../../utils/weatherCodes'
import { ChartFrame } from '../charts/ChartFrame'
import {
  DAILY_METRICS,
  HOURLY_METRICS,
  dailyCharts,
  hourlyCharts,
  uvCategory,
  type DailyMetric,
  type HourlyMetric,
} from '../charts/forecastCharts'
import { CompareView } from '../compare/Compare'
import { ModelSignals } from '../alerts/ModelSignals'
import { HailRisk } from '../hail/HailRisk'
import { OfficialWarnings } from '../alerts/OfficialWarnings'
import { SaveToggle } from '../places/SaveToggle'
import { placeLabel, placeSubtitle } from '../search/place'
import { SourceNote } from '../weather/SourceNote'
import { WeatherStatus } from '../weather/WeatherStatus'
import styles from './Forecasts.module.css'
import { sunText } from '../../utils/sun'
import { scrollRegion } from '../../components/scrollRegion'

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

type View = 'place' | 'compare'

const VIEWS: { id: View; label: string }[] = [
  { id: 'place', label: 'This place' },
  { id: 'compare', label: 'Compare saved places' },
]

export function ForecastsWorkspace() {
  const [view, setView] = useState<View>('place')
  return (
    <div className={styles.workspace}>
      <div className={styles.viewBar}>
        <Segmented label="Forecast view" options={VIEWS} value={view} onChange={setView} />
      </div>
      <div className={styles.view}>{view === 'place' ? <PlaceForecast /> : <ComparePage />}</div>
    </div>
  )
}

function ComparePage() {
  return (
    <div className={styles.page}>
      <CompareView />
    </div>
  )
}

function PlaceForecast() {
  return (
    <WeatherStatus
      level={2}
      idle={
        <WorkspaceMessage belowControls>
          <EmptyState level={2} title="Choose a location">
            <p>
              Search for a place above, or select a point on the Explore globe, to see its hourly and
              16-day forecast in the location’s local time.
            </p>
          </EmptyState>
        </WorkspaceMessage>
      }
      wrap={(node) => <WorkspaceMessage belowControls>{node}</WorkspaceMessage>}
    >
      {(forecast) => <ForecastPage forecast={forecast} />}
    </WeatherStatus>
  )
}

/** Hourly charts cover a week; the hourly table stays at 48 rows. */
const CHART_HOURS = 7 * 24
const TABLE_HOURS = 48

function ForecastPage({ forecast }: { forecast: Forecast }) {
  const { selected } = useSelection()
  const now = useNow()
  const { nearTerm, extended } = splitByConfidence(forecast.daily)

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h2 className={styles.title}>{selected ? placeLabel(selected) : formatLatLon({ lat: forecast.gridLat, lon: forecast.gridLon })}</h2>
          <p className={styles.subtitle}>
            {selected && placeSubtitle(selected) ? `${placeSubtitle(selected)} · ` : ''}
            Times are local to this location ({forecast.timezoneAbbreviation}).
          </p>
        </div>
        {selected && <SaveToggle place={selected} />}
      </header>

      {selected && (
        <section aria-labelledby="warnings-heading" className={styles.block}>
          <h3 id="warnings-heading" className={styles.blockTitle}>
            Official warnings
          </h3>
          <OfficialWarnings place={selected} timeZone={forecast.timezone} />
        </section>
      )}

      <section aria-labelledby="signals-heading" className={styles.block}>
        <h3 id="signals-heading" className={styles.blockTitle}>
          Model signals <span className={styles.blockQualifier}>not warnings</span>
        </h3>
        <ModelSignals forecast={forecast} now={now} />
      </section>

      <section aria-labelledby="hail-heading" className={styles.block}>
        <h3 id="hail-heading" className={styles.blockTitle}>
          Hail risk <span className={styles.blockQualifier}>model-derived index</span>
        </h3>
        <HailRisk lat={selected?.lat ?? forecast.gridLat} lon={selected?.lon ?? forecast.gridLon} timeZone={forecast.timezone} now={now} />
      </section>

      <NowDetails forecast={forecast} now={now} />

      <HourlySection forecast={forecast} now={now} />

      <section aria-labelledby="days-heading" className={styles.block}>
        <DailySection forecast={forecast} />
        <details className={styles.tableToggle}>
          <summary>Table: {forecast.daily.length}-day outlook</summary>
          <div className={styles.scroll} {...scrollRegion('Daily outlook table')}>
            <DailyTable forecast={forecast} nearTerm={nearTerm} extended={extended} now={now} />
          </div>
        </details>
      </section>

      <SourceNote source={forecast.source} />
    </div>
  )
}

/** Everything known about the current hour, beyond the summary on Explore. */
function NowDetails({ forecast, now }: { forecast: Forecast; now: Date }) {
  const { units } = useUnits()
  const tz = forecast.timezone
  const c = forecast.current
  const hour = upcomingHours(forecast.hourly, now, 1)[0]
  const today = forecast.daily[0]
  const clock = (d: Date | null | undefined) => (d ? formatClock(d, tz, units.clock) : NO_DATA)

  const facts: [string, string][] = [
    ['Temperature', formatTemperature(c.temperature, units.temperature)],
    ['Feels like', formatTemperature(c.apparentTemperature, units.temperature)],
    ['Dew point', formatTemperature(hour?.dewPoint ?? null, units.temperature)],
    ['Humidity', formatPercent(c.humidity)],
    ['Wind', `${formatWind(c.windSpeed, units.wind)}${c.windDirection === null ? '' : ` from ${compassPoint(c.windDirection)}`}`],
    ['Gusts', formatWind(c.windGusts, units.wind)],
    ['Pressure (sea level)', formatPressure(c.pressure)],
    ['Cloud cover', formatPercent(c.cloudCover)],
    ['Visibility', formatVisibility(hour?.visibility ?? null, units)],
    ['UV index now', hour ? `${formatUv(hour.uvIndex)} · ${uvCategory(hour.uvIndex)}` : NO_DATA],
    ['Sunrise', sunText(today, 'sunrise', clock)],
    ['Sunset', sunText(today, 'sunset', clock)],
    ['Daylight', formatDuration(today?.daylightDuration ?? null)],
  ]

  return (
    <section aria-labelledby="now-heading" className={styles.block}>
      <div className={styles.blockHead}>
        <h3 id="now-heading" className={styles.blockTitle}>
          Now in detail
        </h3>
        <p className={styles.blockNote}>
          {describeWeather(c.weatherCode)} · valid {clock(c.time)} · model estimate, not a station reading
        </p>
      </div>
      <dl className={styles.facts}>
        {facts.map(([label, value]) => (
          <div key={label} className={styles.fact}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function HourlySection({ forecast, now }: { forecast: Forecast; now: Date }) {
  const { units } = useUnits()
  const [metric, setMetric] = useState<HourlyMetric>('temperature')
  // Recompute when the hour turns, not on every minute tick.
  const hourStart = Math.floor(now.getTime() / 3_600_000) * 3_600_000
  const chartHours = useMemo(
    () => upcomingHours(forecast.hourly, new Date(hourStart), CHART_HOURS),
    [forecast, hourStart],
  )
  const tableHours = chartHours.slice(0, TABLE_HOURS)
  const charts = useMemo(
    () => hourlyCharts(metric, { hours: chartHours, timeZone: forecast.timezone, units }),
    [metric, chartHours, forecast.timezone, units],
  )

  return (
    <section aria-labelledby="hours-heading" className={styles.block}>
      <div className={styles.blockHead}>
        <h3 id="hours-heading" className={styles.blockTitle}>
          Hourly, next {Math.round(chartHours.length / 24)} days
        </h3>
        <Segmented label="Hourly variable" options={HOURLY_METRICS} value={metric} onChange={setMetric} />
      </div>
      {charts.map((c) => (
        <ChartFrame key={c.title} title={c.title} description={c.description} option={c.option} legend={c.legend} />
      ))}
      <details className={styles.tableToggle}>
        <summary>Table: next {tableHours.length} hours</summary>
        <div className={styles.scroll} {...scrollRegion('Hourly forecast table')}>
          <HourlyTable forecast={forecast} hours={tableHours} now={now} />
        </div>
      </details>
    </section>
  )
}

function DailySection({ forecast }: { forecast: Forecast }) {
  const { units } = useUnits()
  const [metric, setMetric] = useState<DailyMetric>('temperature')
  const charts = useMemo(
    () => dailyCharts(metric, { days: forecast.daily, timeZone: forecast.timezone, units }),
    [metric, forecast, units],
  )
  return (
    <>
      <div className={styles.blockHead}>
        <h3 id="days-heading" className={styles.blockTitle}>
          {forecast.daily.length}-day outlook
        </h3>
        <Segmented label="Daily variable" options={DAILY_METRICS} value={metric} onChange={setMetric} />
      </div>
      {charts.map((c) => (
        <ChartFrame key={c.title} title={c.title} description={c.description} option={c.option} legend={c.legend} />
      ))}
    </>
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
      <td className={styles.num}>{sunText(d, 'sunrise', clock)}</td>
      <td className={styles.num}>{sunText(d, 'sunset', clock)}</td>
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
