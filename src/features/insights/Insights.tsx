import { useMemo, useState, type ReactNode } from 'react'
import { placeKey } from '../../app/savedPlacesStorage'
import { useSelection } from '../../app/selectionContext'
import { useUnits } from '../../app/unitsContext'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { Disclosure } from '../../components/Disclosure'
import { EmptyState, ErrorState, LoadingState } from '../../components/States'
import { WorkspaceMessage } from '../../components/WorkspaceMessage'
import { LEAD_DAYS, VERIFICATION_DAYS, fetchDailyHistory, fetchVerification, verificationWindow } from '../../services/history'
import type { GridPoint } from '../../types/history'
import type { Place } from '../../types/weather'
import { formatLatLon } from '../../utils/geo'
import { formatDay } from '../../utils/time'
import { NO_DATA, UNIT_LABELS, convertPrecipitation, convertTemperature, type UnitPreferences } from '../../utils/units'
import { ChartFrame } from '../charts/ChartFrame'
import { placeLabel, placeSubtitle } from '../search/place'
import { SourceNote } from '../weather/SourceNote'
import {
  REFERENCE,
  monthLabel,
  monthlyNormals,
  monthlyStats,
  precipitationPercent,
  recentMonths,
  seasons,
  temperatureAnomaly,
  type MonthlyNormal,
} from './climate'
import { convertTemperatureDelta, monthlyCharts, signed, verificationChart } from './insightCharts'
import { loadNormals, saveNormals, type StoredNormals } from './normalsStorage'
import { useLoad, type Loaded } from './useLoad'
import { verify } from './verification'
import { scrollRegion } from '../../components/scrollRegion'
import styles from './Insights.module.css'

/** History, anomalies and forecast verification for the selected place. */
export function InsightsWorkspace() {
  const { selected } = useSelection()
  if (!selected) {
    return (
      <WorkspaceMessage>
        <EmptyState level={2} title="Choose a location">
          <p>
            Search for a place above, or select a point on the Explore globe, to see its last 12 months of
            temperature and rainfall, how they compare with {REFERENCE.label}, and how well recent forecasts did.
          </p>
          <p>History comes from ERA5 reanalysis, labelled separately from forecasts.</p>
        </EmptyState>
      </WorkspaceMessage>
    )
  }
  return <PlaceInsights key={placeKey(selected)} place={selected} />
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10)
/** Months of daily history loaded: enough for 12 complete months and four complete seasons. */
const RECENT_MONTHS = 16

function gridText(g: GridPoint): string {
  return `${formatLatLon(g)}${g.elevation === null ? '' : `, ${Math.round(g.elevation)} m`}`
}

function failure(state: Loaded<unknown>): string {
  return state.status === 'error' ? (state.retryAfter ? `${state.message} Wait about ${state.retryAfter} seconds.` : state.message) : ''
}

function PlaceInsights({ place }: { place: Place }) {
  const [today] = useState(() => new Date())
  const [attempt, setAttempt] = useState(0)
  const retry = () => setAttempt((n) => n + 1)

  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - RECENT_MONTHS, 1))
  const end = new Date(today.getTime() - 86_400_000)
  const recent = useLoad(`recent#${attempt}`, (signal) =>
    fetchDailyHistory(place.lat, place.lon, isoDay(start), isoDay(end), signal),
  )

  // Normals: from this browser if saved, otherwise only when asked for.
  const [stored] = useState(() => loadNormals(place))
  const [normalsAttempt, setNormalsAttempt] = useState<number | null>(null)
  const fetched = useLoad(stored || normalsAttempt === null ? null : `normals#${normalsAttempt}`, async (signal) => {
    const h = await fetchDailyHistory(place.lat, place.lon, REFERENCE.start, REFERENCE.end, signal)
    const entry: StoredNormals = { grid: h.grid, normals: monthlyNormals(monthlyStats(h)), url: h.url, savedAt: new Date().toISOString() }
    saveNormals(place, entry)
    return entry
  })
  const normals = stored ?? (fetched.status === 'ready' ? fetched.value : null)

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h2 className={styles.title}>{placeLabel(place)}</h2>
        <p className={styles.subtitle}>
          {placeSubtitle(place) ? `${placeSubtitle(place)} · ` : ''}
          history from ERA5 reanalysis, not a weather station
        </p>
      </header>

      {recent.status === 'ready' ? (
        <Recent history={recent.value} normals={normals?.normals ?? null}>
          <NormalsControl
            stored={normals}
            fromBrowser={Boolean(stored)}
            state={fetched}
            onLoad={() => setNormalsAttempt((n) => (n ?? 0) + 1)}
          />
        </Recent>
      ) : (
        <Card heading="Last 12 months">
          {recent.status === 'error' ? (
            <ErrorState title="History unavailable" message={failure(recent)} onRetry={retry} />
          ) : (
            <LoadingState label="Loading ERA5 history" />
          )}
        </Card>
      )}

      <Verification place={place} today={today} />

      {recent.status === 'ready' && <SourceNote source={recent.value.source} />}
    </div>
  )
}

function NormalsControl({
  stored,
  fromBrowser,
  state,
  onLoad,
}: {
  stored: StoredNormals | null
  fromBrowser: boolean
  state: Loaded<StoredNormals>
  onLoad: () => void
}) {
  if (stored) {
    const short = stored.normals.filter((n) => n.temperatureYears < REFERENCE.years || n.precipitationYears < REFERENCE.years)
    return (
      <p className={styles.note}>
        Compared with the {REFERENCE.label} average for ERA5 cell {gridText(stored.grid)}
        {fromBrowser ? `, saved in this browser on ${formatDay(new Date(stored.savedAt), 'UTC')}` : ''}.{' '}
        {short.length > 0 && `Some months have fewer than ${REFERENCE.years} complete years. `}
        <a href={stored.url} target="_blank" rel="noreferrer">
          Reference request
        </a>
      </p>
    )
  }
  return (
    <div className={styles.normals}>
      <p>
        See how each month compares with the {REFERENCE.label} average. This uses about 800 of the 10,000 free
        Open-Meteo requests a day, once; the result is saved in this browser.
      </p>
      {state.status === 'loading' ? (
        <p className={styles.note} role="status">
          Loading 30 years of ERA5…
        </p>
      ) : (
        <>
          {state.status === 'error' && (
            <p className={styles.error} role="alert">
              {failure(state)}
            </p>
          )}
          <Button size="sm" onClick={onLoad}>
            {state.status === 'error' ? 'Try again' : `Load ${REFERENCE.label} averages`}
          </Button>
        </>
      )}
    </div>
  )
}

function units3(units: UnitPreferences) {
  return {
    t: UNIT_LABELS.temperature[units.temperature],
    p: UNIT_LABELS.precipitation[units.precipitation],
    pd: units.precipitation === 'in' ? 2 : 0,
  }
}

function Recent({
  history,
  normals,
  children,
}: {
  history: Parameters<typeof monthlyStats>[0]
  normals: MonthlyNormal[] | null
  children: ReactNode
}) {
  const { units } = useUnits()
  const stats = useMemo(() => monthlyStats(history), [history])
  const months = useMemo(() => recentMonths(stats, 12), [stats])
  const charts = useMemo(() => monthlyCharts(months, normals, units), [months, normals, units])
  const seasonList = useMemo(() => seasons(stats, normals, 4), [stats, normals])
  const { t, p, pd } = units3(units)

  if (!months.length)
    return (
      <Card heading="Last 12 months">
        <p className={styles.note}>ERA5 has no complete months for this cell yet.</p>
      </Card>
    )

  const temp = (v: number | null) => (v === null ? NO_DATA : convertTemperature(v, units.temperature).toFixed(1))
  const tempDiff = (v: number | null) => (v === null ? NO_DATA : signed(convertTemperatureDelta(v, units.temperature)))
  const rain = (v: number | null) => (v === null ? NO_DATA : convertPrecipitation(v, units.precipitation).toFixed(pd))
  const pct = (v: number | null) => (v === null ? NO_DATA : `${Math.round(v)}%`)

  const row = (label: string, tv: number | null, tn: number | null, pv: number | null, pn: number | null) => (
    <tr key={label}>
      <th scope="row">{label}</th>
      <td className={styles.num}>{temp(tv)}</td>
      {normals && <td className={styles.num}>{temp(tn)}</td>}
      {normals && <td className={styles.num}>{tempDiff(temperatureAnomaly(tv, tn))}</td>}
      <td className={styles.num}>{rain(pv)}</td>
      {normals && <td className={styles.num}>{rain(pn)}</td>}
      {normals && <td className={styles.num}>{pct(precipitationPercent(pv, pn))}</td>}
    </tr>
  )
  const head = (first: string) => (
    <thead>
      <tr>
        <th scope="col">{first}</th>
        <th scope="col" className={styles.num}>Mean ({t})</th>
        {normals && <th scope="col" className={styles.num}>Average ({t})</th>}
        {normals && <th scope="col" className={styles.num}>Difference ({t})</th>}
        <th scope="col" className={styles.num}>Total ({p})</th>
        {normals && <th scope="col" className={styles.num}>Average ({p})</th>}
        {normals && <th scope="col" className={styles.num}>Of average</th>}
      </tr>
    </thead>
  )
  const last = months[months.length - 1]
  const lastNormal = normals?.[last.month - 1]
  const lastDiff = temperatureAnomaly(last.temperature, lastNormal?.temperature ?? null)
  const lastPct = precipitationPercent(last.precipitation, lastNormal?.precipitation ?? null)
  const latest = [
    last.temperature === null ? '' : `${temp(last.temperature)} ${t} on average${lastDiff === null ? '' : ` (${tempDiff(lastDiff)} from the ${REFERENCE.label} average)`}`,
    last.precipitation === null ? '' : `${rain(last.precipitation)} ${p} of rain and snow${lastPct === null ? '' : ` (${pct(lastPct)} of average)`}`,
  ].filter(Boolean)

  return (
    <>
      <Card heading="Last 12 months">
        {latest.length > 0 && (
          <p className={styles.lead}>
            <strong>{monthLabel(last)}:</strong> {latest.join(', ')}.
          </p>
        )}
        {children}
        <div className={styles.charts}>
          {charts.map((c) => (
            <ChartFrame key={c.title} title={c.title} description={c.description} option={c.option} legend={c.legend} height={200} />
          ))}
        </div>
        <Disclosure summary={`Table: months${normals ? ` compared with ${REFERENCE.label}` : ''}`}>
          <div className={styles.scroll} {...scrollRegion('Monthly table')}>
            <table className={styles.table}>
              <caption className={styles.caption}>Monthly temperature and precipitation</caption>
              {head('Month')}
              <tbody>
                {months.map((m) => {
                  const n = normals?.[m.month - 1]
                  return row(monthLabel(m), m.temperature, n?.temperature ?? null, m.precipitation, n?.precipitation ?? null)
                })}
              </tbody>
            </table>
          </div>
        </Disclosure>
        <p className={styles.note}>
          ERA5 blends observations with a weather model on a 0.25° grid (about 25 km). Local calendar months for the cell at {gridText(history.grid)}. ERA5 runs about 5 days behind, so the
          latest complete month is {monthLabel(last)}; partial months are left out, never estimated.{' '}
          <a href={history.url} target="_blank" rel="noreferrer">
            Data request
          </a>
        </p>

      </Card>

      <Card heading="Seasons">
        {seasonList.length ? (
          <div className={styles.scroll} {...scrollRegion('Seasons table')}>
            <table className={styles.table}>
              <caption className={styles.caption}>
                The last {seasonList.length} complete seasons, named by their months so they read the same in both
                hemispheres.
              </caption>
              {head('Season')}
              <tbody>
                {seasonList.map((s) => row(s.label, s.temperature, s.normalTemperature, s.precipitation, s.normalPrecipitation))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={styles.note}>No complete season in the loaded months yet.</p>
        )}
      </Card>
    </>
  )
}

function Verification({ place, today }: { place: Place; today: Date }) {
  const { units } = useUnits()
  const [attempt, setAttempt] = useState(0)
  const state = useLoad(`verify#${attempt}`, (signal) => fetchVerification(place.lat, place.lon, today, signal))
  const summary = useMemo(() => (state.status === 'ready' ? verify(state.value) : null), [state])
  const chart = useMemo(() => (summary ? verificationChart(summary.scores, units) : null), [summary, units])
  const { t } = units3(units)
  const window = verificationWindow(today)
  // The headline: the shortest and longest lead times that have a score.
  const withScore = summary?.scores.filter((x) => x.mae !== null) ?? []
  const scored = withScore.length > 1 ? [withScore[0], withScore[withScore.length - 1]] : withScore
  const delta = (v: number | null, digits = 2, sign = false) =>
    v === null ? NO_DATA : sign ? signed(convertTemperatureDelta(v, units.temperature), digits) : convertTemperatureDelta(v, units.temperature).toFixed(digits)

  return (
    <Card heading="How recent forecasts did" qualifier="temperature">
      {state.status === 'loading' && <LoadingState label="Loading archived forecasts" />}
      {state.status === 'error' && (
        <ErrorState title="Verification unavailable" message={failure(state)} onRetry={() => setAttempt((n) => n + 1)} />
      )}
      {state.status === 'ready' && summary && chart && (
        <>
          {scored.length > 0 && (
            <p className={styles.lead}>
              {scored.map((x, i) => (
                <span key={x.lead}>
                  {i === 0 ? 'Forecasts issued ' : '; '}
                  <strong>{x.lead === 1 ? '1 day' : `${x.lead} days`}</strong> ahead
                  {i === 0 ? ' missed by ' : ', by '}
                  <strong>
                    {delta(x.mae, 1)} {t}
                  </strong>
                  {i === 0 && ' on average'}
                </span>
              ))}
              . Compared with ERA5 reanalysis, not a thermometer.
            </p>
          )}
          <ChartFrame title={chart.title} description={chart.description} option={chart.option} legend={chart.legend} height={200} />
          <div className={styles.scroll} {...scrollRegion('Verification table')}>
            <table className={styles.table}>
              <caption className={styles.caption}>
                Hourly 2 m temperature,{' '}
                {summary.from && summary.to
                  ? `${formatDay(summary.from, state.value.timezone)} to ${formatDay(summary.to, state.value.timezone)}`
                  : 'no paired hours'}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Issued ahead</th>
                  <th scope="col" className={styles.num}>Hours compared</th>
                  <th scope="col" className={styles.num}>Days</th>
                  <th scope="col" className={styles.num}>Mean absolute error ({t})</th>
                  <th scope="col" className={styles.num}>Bias ({t})</th>
                </tr>
              </thead>
              <tbody>
                {summary.scores.map((s) => (
                  <tr key={s.lead}>
                    <th scope="row">{s.lead === 1 ? '1 day' : `${s.lead} days`}</th>
                    <td className={styles.num}>{s.pairs}</td>
                    <td className={styles.num}>{s.days}</td>
                    <td className={styles.num}>{delta(s.mae)}</td>
                    <td className={styles.num}>{delta(s.bias, 2, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Disclosure summary="Method and limits">
            <div className={styles.prose}>
              <p>
                <strong>Method.</strong> Forecasts are Open-Meteo’s best-match hourly temperature as issued 1 to{' '}
                {LEAD_DAYS} days (24 to {LEAD_DAYS * 24} hours) before each hour, from its Previous Runs archive. Each is
                compared with ERA5 for the same hour, over the {VERIFICATION_DAYS} days to {window.end}; hours ERA5 has
                not reached yet are left out. Mean absolute error is the average size of the miss; bias is the average
                of forecast minus ERA5, so a positive bias means forecasts ran warm.
              </p>
              <p>
                <strong>Limits.</strong> ERA5 is a reanalysis, not a thermometer reading, and its cell (
                {gridText(state.value.referenceGrid)}) is coarser than the forecast’s ({gridText(state.value.forecastGrid)}
                ), so part of each difference is the grid, not the forecast. Hours in a row are not independent, so the
                hour counts overstate how much evidence there is; the number of days is the fairer guide. One place and
                one month say little about a model in general.
              </p>
              <p>
                Tempest does not keep its own forecast archive: it has no server, and the provider’s archive (from 2024)
                already records forecasts as issued.{' '}
                <a href={state.value.urls.forecasts} target="_blank" rel="noreferrer">
                  Forecast request
                </a>{' '}
                ·{' '}
                <a href={state.value.urls.reference} target="_blank" rel="noreferrer">
                  ERA5 request
                </a>
              </p>
            </div>
          </Disclosure>
        </>
      )}
    </Card>
  )
}
