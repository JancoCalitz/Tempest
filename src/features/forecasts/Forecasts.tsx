import { useMemo, useState } from 'react'
import { useSelection } from '../../app/selectionContext'
import { useLayout } from '../../app/useLayout'
import { useNow } from '../../app/useNow'
import { useUnits } from '../../app/unitsContext'
import { Card } from '../../components/Card'
import { Disclosure } from '../../components/Disclosure'
import { Segmented } from '../../components/Segmented'
import { EmptyState } from '../../components/States'
import { WorkspaceMessage } from '../../components/WorkspaceMessage'
import type { DailyPoint, Forecast } from '../../types/weather'
import { LOWER_CONFIDENCE_FROM_DAY, splitByConfidence, upcomingHours } from '../../utils/forecast'
import { formatLatLon } from '../../utils/geo'
import { formatClock, relativeDay } from '../../utils/time'
import {
  NO_DATA,
  formatPercent,
  formatPrecipitation,
  formatTemperature,
  formatUv,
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
  type DailyMetric,
  type HourlyMetric,
} from '../charts/forecastCharts'
import { CompareView } from '../compare/Compare'
import { ModelSignals } from '../alerts/ModelSignals'
import { SIGNAL_HOURS, modelSignals } from '../alerts/signalRules'
import { HailRisk } from '../hail/HailRisk'
import { OfficialWarnings } from '../alerts/OfficialWarnings'
import { SaveToggle } from '../places/SaveToggle'
import { ShareLink } from '../places/ShareLink'
import { placeLabel, placeSubtitle } from '../search/place'
import { SourceNote } from '../weather/SourceNote'
import { WeatherStatus } from '../weather/WeatherStatus'
import { DailyOutlook } from '../weather/DailyOutlook'
import { NowHero } from '../weather/NowHero'
import { WeatherGrid } from '../weather/WeatherGrid'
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

/** Hourly charts cover a week; the grid above them covers 48 hours. */
const CHART_HOURS = 7 * 24
const GRID_HOURS = 48

function ForecastPage({ forecast }: { forecast: Forecast }) {
  const { selected } = useSelection()
  const { units } = useUnits()
  const now = useNow()
  const { nearTerm, extended } = splitByConfidence(forecast.daily)
  // Recompute when the hour turns, not on every minute tick.
  const hourStart = Math.floor(now.getTime() / 3_600_000) * 3_600_000
  // Two hours beyond the grid, so its last 3 h column is a full total.
  const gridHours = useMemo(
    () => upcomingHours(forecast.hourly, new Date(hourStart), GRID_HOURS + 2),
    [forecast, hourStart],
  )
  // Small screens open with the weather; charts and technical detail start closed.
  const folded = useLayout() === 'mobile'
  // Never closed over something the rules have flagged.
  const signalled = useMemo(
    () => modelSignals(upcomingHours(forecast.hourly, new Date(hourStart), SIGNAL_HOURS), units).some((s) => s.status === 'met'),
    [forecast, hourStart, units],
  )
  const subtitle = selected ? placeSubtitle(selected) : ''

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h2 className={styles.title}>{selected ? placeLabel(selected) : formatLatLon({ lat: forecast.gridLat, lon: forecast.gridLon })}</h2>
          <p className={styles.subtitle}>
            {subtitle ? `${subtitle} · ` : ''}local time {formatClock(now, forecast.timezone, units.clock)} ({forecast.timezoneAbbreviation})
          </p>
        </div>
        {selected && (
          <div className={styles.placeActions}>
            <SaveToggle place={selected} />
            <ShareLink place={selected} />
          </div>
        )}
      </header>

      {selected && (
        <section aria-labelledby="warnings-heading">
          <h3 id="warnings-heading" className="visually-hidden">
            Official warnings
          </h3>
          <OfficialWarnings place={selected} timeZone={forecast.timezone} />
        </section>
      )}

      <Card heading="Now">
        <NowHero forecast={forecast} now={now} />
      </Card>

      <WeatherGrid
        heading={`Next ${Math.min(GRID_HOURS, gridHours.length)} hours`}
        hours={gridHours}
        show={GRID_HOURS}
        daily={forecast.daily}
        units={units}
        timeZone={forecast.timezone}
        now={now}
      />

      <Card heading={`${forecast.daily.length}-day outlook`}>
        <DailyOutlook days={forecast.daily} units={units} timeZone={forecast.timezone} now={now} />
        <Disclosure summary="Full table with UV and sun times">
          <div className={styles.scroll} {...scrollRegion('Daily outlook table')}>
            <DailyTable forecast={forecast} nearTerm={nearTerm} extended={extended} now={now} />
          </div>
        </Disclosure>
      </Card>

      <HourlyCharts forecast={forecast} hourStart={hourStart} folded={folded} />
      <DailyCharts forecast={forecast} folded={folded} />

      <Card heading="Model signals" qualifier="not warnings" folded={folded && !signalled}>
        <ModelSignals forecast={forecast} now={now} />
      </Card>

      <Card heading="Hail risk" qualifier="model-derived index" folded={folded}>
        <HailRisk lat={selected?.lat ?? forecast.gridLat} lon={selected?.lon ?? forecast.gridLon} timeZone={forecast.timezone} now={now} />
      </Card>

      <SourceNote source={forecast.source} />
    </div>
  )
}

function HourlyCharts({ forecast, hourStart, folded }: { forecast: Forecast; hourStart: number; folded: boolean }) {
  const { units } = useUnits()
  const [metric, setMetric] = useState<HourlyMetric>('temperature')
  const chartHours = useMemo(
    () => upcomingHours(forecast.hourly, new Date(hourStart), CHART_HOURS),
    [forecast, hourStart],
  )
  const charts = useMemo(
    () => hourlyCharts(metric, { hours: chartHours, timeZone: forecast.timezone, units }),
    [metric, chartHours, forecast.timezone, units],
  )
  return (
    <Card
      heading={`Hourly charts, next ${Math.round(chartHours.length / 24)} days`}
      folded={folded}
      actions={<Segmented label="Hourly variable" options={HOURLY_METRICS} value={metric} onChange={setMetric} />}
    >
      {charts.map((c) => (
        <ChartFrame key={c.title} title={c.title} description={c.description} option={c.option} legend={c.legend} />
      ))}
    </Card>
  )
}

function DailyCharts({ forecast, folded }: { forecast: Forecast; folded: boolean }) {
  const { units } = useUnits()
  const [metric, setMetric] = useState<DailyMetric>('temperature')
  const charts = useMemo(
    () => dailyCharts(metric, { days: forecast.daily, timeZone: forecast.timezone, units }),
    [metric, forecast, units],
  )
  return (
    <Card
      heading={`Daily charts, ${forecast.daily.length} days`}
      folded={folded}
      actions={<Segmented label="Daily variable" options={DAILY_METRICS} value={metric} onChange={setMetric} />}
    >
      {charts.map((c) => (
        <ChartFrame key={c.title} title={c.title} description={c.description} option={c.option} legend={c.legend} />
      ))}
    </Card>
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
