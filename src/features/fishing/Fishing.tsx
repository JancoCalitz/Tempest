import { useEffect, useMemo, useRef, useState } from 'react'
import { placeKey } from '../../app/savedPlacesStorage'
import { useSelection } from '../../app/selectionContext'
import { useLayout } from '../../app/useLayout'
import { useNow } from '../../app/useNow'
import { useUnits } from '../../app/unitsContext'
import { Button } from '../../components/Button'
import { Segmented } from '../../components/Segmented'
import { EmptyState, ErrorState, LoadingState } from '../../components/States'
import { WorkspaceMessage } from '../../components/WorkspaceMessage'
import { fetchMarine, fetchSecondOpinion } from '../../services/marine'
import { WeatherServiceError } from '../../services/openMeteo'
import { WARNING_SOURCES, fetchSawsCopy } from '../../services/warnings'
import type { MarineForecast, MarineHour, SecondOpinion, SecondOpinionHour } from '../../types/marine'
import type { MissingWarning, OfficialAlert } from '../../types/warnings'
import type { Forecast, Place } from '../../types/weather'
import { formatLatLon } from '../../utils/geo'
import { dayKey, formatAge, formatClock, formatHour, relativeDay } from '../../utils/time'
import {
  NO_DATA,
  UNIT_LABELS,
  compassPoint,
  convertWind,
  formatTemperature,
  formatVisibility,
  formatWaveHeight,
  formatWind,
  type UnitPreferences,
} from '../../utils/units'
import { MissingWarnings } from '../alerts/MissingWarnings'
import { SaveToggle } from '../places/SaveToggle'
import { ShareLink } from '../places/ShareLink'
import { placeLabel, placeSubtitle } from '../search/place'
import { SourceNote } from '../weather/SourceNote'
import { WeatherStatus } from '../weather/WeatherStatus'
import { CompareSpots } from './CompareSpots'
import { LimitsForm } from './LimitsForm'
import { SeaGrid, type GridStep } from './SeaGrid'
import { LATER_DAYS, SURE_DAYS, daySummaries, type DaySummary } from './daySummary'
import { DAY_STATUS, dayLine, limitsSummary, windowText } from './dayText'
import { sawsCovers, spotAlerts, spotChecks } from './spot'
import { SolunarTimes } from './SolunarTimes'
import {
  STATUS_TEXT,
  isMarineWarning,
  loadLimits,
  saveLimits,
  tideTurns,
  windows,
  type FishingLimits,
  type HourCheck,
  type OpenSea,
  type Reason,
} from './fishingRules'
import styles from './Fishing.module.css'

const SAWS_MARINE_URL = 'https://www.weathersa.co.za/home/marine'
const SANHO_URL = 'https://www.sanho.co.za/'
const NSRI_URL = 'https://www.nsri.org.za/'
/** Hours in the grid; the day blocks above it look further. */
const GRID_HOURS = 48
/** Beyond this, the sea forecast point may not reflect the chosen spot. */
const FAR_KM = 25

type Scope = 'place' | 'compare'

const SCOPES: { id: Scope; label: string }[] = [
  { id: 'place', label: 'This place' },
  { id: 'compare', label: 'Compare saved spots' },
]

/** Sea conditions against the user's own limits: one place, or saved spots side by side. */
export function FishingWorkspace() {
  const { select } = useSelection()
  const [scope, setScope] = useState<Scope>('place')
  return (
    <div className={styles.workspace}>
      <div className={styles.viewBar}>
        <Segmented label="Fishing places" options={SCOPES} value={scope} onChange={setScope} />
      </div>
      <div className={styles.view}>
        {scope === 'place' ? (
          <SelectedPlace />
        ) : (
          <CompareSpots
            onOpen={(place) => {
              select(place)
              setScope('place')
            }}
          />
        )}
      </div>
    </div>
  )
}

function SelectedPlace() {
  const { selected } = useSelection()
  return (
    <WeatherStatus
      level={2}
      idle={
        <WorkspaceMessage belowControls>
          <EmptyState level={2} title="Choose a launch site">
            <p>
              Search for a harbour or coastal town above, or select a point at sea on the Explore globe, to check the
              next seven days of wind, waves and swell against your own limits.
            </p>
          </EmptyState>
        </WorkspaceMessage>
      }
      wrap={(node) => <WorkspaceMessage belowControls>{node}</WorkspaceMessage>}
    >
      {(forecast) => (selected ? <PlaceFishing key={placeKey(selected)} place={selected} forecast={forecast} /> : null)}
    </WeatherStatus>
  )
}

type Load<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; message: string; retryAfter?: number }

function failure(err: unknown, fallback: string) {
  return err instanceof WeatherServiceError ? { message: err.message, retryAfter: err.retryAfter } : { message: fallback }
}

function useMarine(lat: number, lon: number, attempt: number): Load<MarineForecast> {
  const key = `${lat},${lon}#${attempt}`
  const [result, setResult] = useState<{ key: string; state: Load<MarineForecast> } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetchMarine(lat, lon, controller.signal).then(
      (data) => setResult({ key, state: { status: 'ready', data } }),
      (err: unknown) => {
        if (controller.signal.aborted) return
        setResult({ key, state: { status: 'error', ...failure(err, 'The sea forecast could not be loaded.') } })
      },
    )
    return () => controller.abort()
  }, [key, lat, lon])
  return result?.key === key ? result.state : { status: 'loading' }
}

/** GFS wind and GFS-Wave waves for the same spot; failure leaves the rest of the page alone. */
function useSecondOpinion(lat: number, lon: number, attempt: number): Load<SecondOpinion> {
  const key = `${lat},${lon}#${attempt}`
  const [result, setResult] = useState<{ key: string; state: Load<SecondOpinion> } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetchSecondOpinion(lat, lon, controller.signal).then(
      (data) => setResult({ key, state: { status: 'ready', data } }),
      (err: unknown) => {
        if (controller.signal.aborted) return
        setResult({ key, state: { status: 'error', ...failure(err, 'The GFS second opinion could not be loaded.') } })
      },
    )
    return () => controller.abort()
  }, [key, lat, lon])
  return result?.key === key ? result.state : { status: 'loading' }
}

type WarningsLoad =
  | { status: 'uncovered' }
  | Load<{ alerts: OfficialAlert[]; missing: MissingWarning[]; retrievedAt: Date; via: 'relay' | 'copy' }>

/** SAWS warnings covering the place or its sea point (marine areas reach offshore). */
function useSawsWarnings(place: Place, seaPoint: { lat: number; lon: number } | null, attempt: number): WarningsLoad {
  const { lat, lon } = place
  const seaLat = seaPoint?.lat ?? null
  const seaLon = seaPoint?.lon ?? null
  const covered = sawsCovers(place, seaPoint)
  const key = `${lat},${lon},${seaLat},${seaLon}#${attempt}`
  const [result, setResult] = useState<{ key: string; state: WarningsLoad } | null>(null)
  useEffect(() => {
    if (!covered) return
    const controller = new AbortController()
    fetchSawsCopy(controller.signal).then(
      (copy) => {
        const sea = seaLat !== null && seaLon !== null ? { lat: seaLat, lon: seaLon } : null
        const alerts = spotAlerts(copy, { lat, lon }, sea)
        const { missing, retrievedAt, via } = copy
        setResult({ key, state: { status: 'ready', data: { alerts, missing, retrievedAt, via } } })
      },
      (err: unknown) => {
        if (controller.signal.aborted) return
        setResult({ key, state: { status: 'error', ...failure(err, 'The SAWS warnings could not be loaded.') } })
      },
    )
    return () => controller.abort()
  }, [key, covered, lat, lon, seaLat, seaLon])
  if (!covered) return { status: 'uncovered' }
  return result?.key === key ? result.state : { status: 'loading' }
}

function PlaceFishing({ place, forecast }: { place: Place; forecast: Forecast }) {
  const [attempt, setAttempt] = useState(0)
  const marine = useMarine(place.lat, place.lon, attempt)
  const now = useNow()
  const { units } = useUnits()

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h2 className={styles.title}>{placeLabel(place)}</h2>
          <p className={styles.subtitle}>
            {placeSubtitle(place) ? `${placeSubtitle(place)} · ` : ''}
            next 7 days · local time {formatClock(now, forecast.timezone, units.clock)} ({forecast.timezoneAbbreviation})
          </p>
        </div>
        <div className={styles.placeActions}>
          <SaveToggle place={place} />
          <ShareLink place={place} />
        </div>
      </header>
      {marine.status === 'loading' && <LoadingState label="Loading the sea forecast" />}
      {marine.status === 'error' && (
        <ErrorState
          title="Sea forecast unavailable"
          message={marine.retryAfter ? `${marine.message} Wait about ${marine.retryAfter} seconds.` : marine.message}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}
      {marine.status === 'ready' &&
        (marine.data.seaPoint ? (
          <SeaPage place={place} forecast={forecast} marine={marine.data} />
        ) : (
          <EmptyState title="No sea forecast here">
            <p>
              Open-Meteo’s marine model has no sea within reach of this point, so there are no waves or swell to show.
              Search for a harbour or coastal town, or select a point at sea on the Explore globe.
            </p>
          </EmptyState>
        ))}
    </div>
  )
}

type FishingView = 'overview' | 'hourly' | 'tides'

const VIEWS: { id: FishingView; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'hourly', label: 'Hourly' },
  { id: 'tides', label: 'Tides & moon' },
]

function SeaPage({ place, forecast, marine }: { place: Place; forecast: Forecast; marine: MarineForecast }) {
  const { units } = useUnits()
  const now = useNow()
  const tz = forecast.timezone
  const [limits, setLimitsState] = useState<FishingLimits>(() => loadLimits())
  const setLimits = (next: FishingLimits) => {
    setLimitsState(next)
    saveLimits(next)
  }
  const [warningsAttempt, setWarningsAttempt] = useState(0)
  const warnings = useSawsWarnings(place, marine.seaPoint, warningsAttempt)
  const alerts = useMemo(() => (warnings.status === 'ready' ? warnings.data.alerts : []), [warnings])
  const [opinionAttempt, setOpinionAttempt] = useState(0)
  const opinion = useSecondOpinion(place.lat, place.lon, opinionAttempt)

  const allChecks = useMemo(
    () => spotChecks(marine, forecast.daily, limits, alerts, now),
    [marine, forecast.daily, limits, alerts, now],
  )
  // The grid starts now, or at midnight of the day picked.
  const [fromDay, setFromDay] = useState<string | null>(null)
  const checks = useMemo(() => {
    const at = fromDay === null ? 0 : allChecks.findIndex((c) => dayKey(c.hour.time, tz) === fromDay)
    return allChecks.slice(Math.max(0, at), Math.max(0, at) + GRID_HOURS)
  }, [allChecks, fromDay, tz])
  // Stretches that touch the grid, at their full length even where they run past it.
  const spans = useMemo(() => {
    const [first, last] = [checks[0]?.hour.time, checks.at(-1)?.hour.time]
    return first && last ? windows(allChecks).filter((s) => s.end > first && s.start <= last) : []
  }, [allChecks, checks])
  const tides = useMemo(() => tideTurns(allChecks.map((c) => c.hour)), [allChecks])
  const [picked, setPicked] = useState<number | null>(null)
  const [step, setStep] = useState<GridStep>(3)
  const [editing, setEditing] = useState(false)
  // Phones show one part at a time; wider screens show everything.
  const tabbed = useLayout() === 'mobile'
  const [view, setView] = useState<FishingView>('overview')
  const shows = (v: FishingView) => !tabbed || view === v
  const firstWindow = spans.length ? checks.findIndex((c) => c.hour.time.getTime() === spans[0].start.getTime()) : 0
  // Without a window, a day picked opens at its first light rather than at midnight.
  const firstLight = fromDay === null ? 0 : checks.findIndex((c) => c.daylight === true)
  const selectedIndex =
    picked !== null && picked < checks.length ? picked : Math.max(0, spans.length ? firstWindow : firstLight)
  const current = checks[selectedIndex]

  const when = (d: Date) => `${relativeDay(d, tz, now)} ${formatHour(d, tz, units.clock)}`
  const sea = marine.seaPoint!

  const far = marine.distanceKm !== null && marine.distanceKm > FAR_KM
  const days = daySummaries(allChecks, tides, tz, SURE_DAYS + LATER_DAYS)
  const soon = days.slice(0, SURE_DAYS)
  const later = days.slice(SURE_DAYS)
  const hoursCard = useRef<HTMLElement>(null)
  const showHours = (key: string) => {
    pickDay(key)
    setView('hourly')
    setJump((n) => n + 1)
  }
  const pickDay = (key: string) => {
    setFromDay(key === days[0]?.key ? null : key)
    setPicked(null)
  }
  // After a day's "Hour by hour": bring the grid into view and move focus to it.
  const [jump, setJump] = useState(0)
  useEffect(() => {
    if (jump === 0) return
    hoursCard.current?.focus({ preventScroll: true })
    hoursCard.current?.scrollIntoView?.({ block: 'start' })
  }, [jump])

  return (
    <>
      <section aria-labelledby="marine-warnings-heading" className={styles.warningsBar}>
        <h3 id="marine-warnings-heading" className="visually-hidden">
          Official warnings
        </h3>
        <MarineWarnings state={warnings} when={when} onRetry={() => setWarningsAttempt((n) => n + 1)} />
      </section>

      {far && (
        <p className={styles.farNote}>
          <strong>The nearest sea forecast point is {Math.round(marine.distanceKm!)} km away.</strong> That is far enough
          that conditions at your launch may differ a lot.
        </p>
      )}

      {tabbed && <Segmented label="Fishing view" options={VIEWS} value={view} onChange={setView} />}

      {shows('overview') && (
        <>
          <section aria-label="The next days at a glance" className={styles.days}>
            {soon.map((d) => (
              <DayBlock key={d.key} day={d} label={relativeDay(d.first, tz, now)} units={units} tz={tz} onHours={() => showHours(d.key)} />
            ))}
          </section>

          {later.length > 0 && <LaterDays days={later} units={units} tz={tz} now={now} onHours={showHours} />}

          <section aria-labelledby="limits-heading" className={styles.boat}>
            <div className={styles.boatLine}>
              <h3 id="limits-heading" className={styles.boatTitle}>
                Your limits
              </h3>
              <p className={styles.boatSummary}>{limitsSummary(limits, units)}</p>
              <Button
                size="sm"
                aria-expanded={editing}
                aria-controls="limits-form"
                onClick={() => setEditing((v) => !v)}
              >
                {editing ? 'Done' : 'Edit limits'}
              </Button>
            </div>
            {editing && (
              <div id="limits-form">
                <LimitsForm limits={limits} onChange={setLimits} />
              </div>
            )}
          </section>
        </>
      )}

      {shows('hourly') && (
        <>
          <section ref={hoursCard} tabIndex={-1} aria-labelledby="hours-heading" className={styles.card}>
            <h3 id="hours-heading" className={styles.blockTitle}>
              {fromDay === null || !checks[0] ? `Next ${checks.length} hours` : `${checks.length} hours from ${relativeDay(checks[0].hour.time, tz, now)}`}{' '}
              <span className={styles.blockQualifier}>model forecast</span>
            </h3>
            <label className={styles.fromDay}>
              Start from
              <select className={styles.daySelect} value={fromDay ?? days[0]?.key} onChange={(e) => pickDay(e.target.value)}>
                {days.map((d, i) => (
                  <option key={d.key} value={d.key}>
                    {i === 0 ? 'Now' : relativeDay(d.first, tz, now)}
                    {i >= SURE_DAYS ? ' (less certain)' : ''}
                  </option>
                ))}
              </select>
            </label>
            <p className={styles.summary}>
              {spans.length === 0 ? (
                <>No stretch of two or more hours is within your limits in these {checks.length} hours.</>
              ) : (
                <>
                  Within your limits:{' '}
                  {spans.map((s, i) => (
                    <span key={s.start.getTime()}>
                      {i > 0 && '; '}
                      <strong>
                        {when(s.start)}–{formatHour(s.end, tz, units.clock)}
                      </strong>{' '}
                      ({s.hours} h)
                    </span>
                  ))}
                  .
                </>
              )}
            </p>
            {marine.offshore.length === 0 && (
              <p className={styles.farNote}>
                No open-sea points were found around this spot, so only the coastal cell is checked.
              </p>
            )}
            <SeaGrid
              checks={checks}
              weather={forecast.hourly}
              daily={forecast.daily}
              opinion={opinion.status === 'ready' ? opinion.data.hours : null}
              tides={tides}
              limits={limits}
              units={units}
              timeZone={tz}
              now={now}
              step={step}
              onStep={setStep}
              selected={selectedIndex}
              onSelect={setPicked}
            />
            {current && (
              <HourDetail
                check={current}
                units={units}
                when={when}
                limits={limits}
                opinion={opinion}
                onRetryOpinion={() => setOpinionAttempt((n) => n + 1)}
              />
            )}
          </section>
        </>
      )}

      {shows('tides') && (
        <>
          <div className={styles.pair}>
              <section aria-labelledby="tides-heading" className={styles.card}>
              <h3 id="tides-heading" className={styles.blockTitle}>
                Tides <span className={styles.blockQualifier}>approximate, not for navigation</span>
              </h3>
              {tides.length === 0 ? (
                <p className={styles.note}>The model sent no sea-level values to find high and low water.</p>
              ) : (
                <ul className={styles.tides}>
                  {tides.filter((t) => t.time <= allChecks[Math.min(GRID_HOURS, allChecks.length) - 1].hour.time).map((t) => (
                    <li key={t.time.getTime()}>
                      <span className={styles.tideKind}>{t.kind === 'high' ? 'High' : 'Low'}</span>{' '}
                      <span className={styles.mono}>about {when(t.time)}</span>{' '}
                      <span className={styles.muted}>
                        ({t.level >= 0 ? '+' : '−'}
                        {formatWaveHeight(Math.abs(t.level), units)})
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className={styles.note}>
                From the model’s sea level (tide plus surge), so times are within about half an hour. Use the{' '}
                <a href={SANHO_URL} target="_blank" rel="noreferrer">
                  SA Navy Hydrographic Office
                </a>{' '}
                tide tables for anything that matters.
              </p>
            </section>

            <section aria-labelledby="solunar-heading" className={styles.card}>
              <h3 id="solunar-heading" className={styles.blockTitle}>
                Moon and solunar times <span className={styles.blockQualifier}>traditional guide, not a forecast</span>
              </h3>
              <SolunarTimes
                lat={place.lat}
                lon={place.lon}
                daily={forecast.daily}
                timeZone={tz}
                clock={units.clock}
                now={now}
              />
            </section>
          </div>
        </>
      )}

      <details className={styles.about}>
        <summary>About this data</summary>
        <div className={styles.notes}>
          <p>
            Sea forecast point {formatLatLon(sea)}
            {marine.distanceKm !== null && <>, {Math.round(marine.distanceKm)} km from the selected point</>}. Wind is from the weather model’s nearest sea cell ({formatLatLon(marine.windPoint)}).
          </p>
          <p>
            The sea forecast point is the nearest sea cell, which in a bay or behind a headland can be much calmer than
            the open sea a boat heads into. Tempest also samples the sea 10, 20 and 40 km out in eight directions, and
            checks your wave limits against the roughest of those within the distance you go, as well as at the coast.
          </p>
          <p>
            Wave models work on cells several kilometres wide. They do not resolve harbour mouths, river bars, reefs or
            the surf line, where waves can be much bigger or steeper. Wave height is the significant height: about one
            wave in a few thousand can be twice that.
          </p>
          <p>
            Tempest only compares the forecast with the limits you set. It does not decide what is safe for your boat,
            crew or launch. Check the{' '}
            <a href={SAWS_MARINE_URL} target="_blank" rel="noreferrer">
              SAWS marine forecast
            </a>{' '}
            before going out, log your trip with your club or the{' '}
            <a href={NSRI_URL} target="_blank" rel="noreferrer">
              NSRI
            </a>
            , and turn back if the sea is worse than forecast.
          </p>
        </div>
      </details>
      <p className={styles.note}>
        Tempest compares the forecast with your limits; it does not decide what is safe. Check the{' '}
        <a href={SAWS_MARINE_URL} target="_blank" rel="noreferrer">
          SAWS marine forecast
        </a>{' '}
        before going out.
      </p>
      <SourceNote source={marine.source} />
    </>
  )
}

function MarineWarnings({
  state,
  when,
  onRetry,
}: {
  state: WarningsLoad
  when: (d: Date) => string
  onRetry: () => void
}) {
  if (state.status === 'uncovered') {
    return (
      <p className={styles.note}>
        Tempest has no official marine warning feed for this area (only SAWS, for South Africa). Check your national
        weather service’s marine warnings before going out.
      </p>
    )
  }
  if (state.status === 'loading') {
    return (
      <p className={styles.note} role="status">
        Checking SAWS warnings…
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <ErrorState
        title="SAWS warnings unavailable"
        message={`${state.message} Until they load, check the SAWS marine page yourself.`}
        onRetry={onRetry}
      />
    )
  }
  const { alerts, missing, retrievedAt, via } = state.data
  if (alerts.length === 0 && missing.length === 0) {
    return (
      <p className={styles.clear}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" focusable="false">
          <circle cx="8" cy="8" r="6.5" />
          <path d="M5 8.2l2 2 4-4.4" />
        </svg>
        <span>
          <span className={styles.clearText}>No SAWS warning covers this place or its sea forecast point.</span>{' '}
          <span className={styles.muted}>
            {via === 'relay' ? <>Read {formatAge(retrievedAt)}</> : <>Copy from {formatAge(retrievedAt)}, can lag behind SAWS</>}
            {' · '}
            <a href={SAWS_MARINE_URL} target="_blank" rel="noreferrer">
              SAWS marine page
            </a>
          </span>
        </span>
      </p>
    )
  }
  return (
    <div className={styles.warnings}>
      {alerts.length === 0 ? (
        <p className={styles.none}>
          None of the SAWS warnings Tempest could read cover this place or its sea forecast point.
        </p>
      ) : (
        <ul className={styles.alerts}>
          {alerts.map((a) => (
            <li key={a.id} className={styles.alert}>
              <h4 className={styles.event}>
                {a.event}
                {isMarineWarning(a) && <span className={styles.tag}>Overrides your limits</span>}
              </h4>
              <p className={styles.alertMeta}>
                {a.terms.find((t) => t.label === 'Level')?.value ?? 'Level not stated'}
                {a.onset && <> · from {when(a.onset)}</>}
                {a.until && <> · until {when(a.until)}</>}
              </p>
              {a.area && <p className={styles.note}>{a.area}</p>}
              {a.description && <p className={styles.alertText}>{a.description}</p>}
            </li>
          ))}
        </ul>
      )}
      <MissingWarnings missing={missing} effect="They may cover this place, and are not counted against your limits." />
      <p className={styles.note}>
        {via === 'relay' ? (
          <>From the {WARNING_SOURCES.saws.authority}, read {formatAge(retrievedAt)}. </>
        ) : (
          <>
            From the {WARNING_SOURCES.saws.authority}, copied {formatAge(retrievedAt)}. This copy is refreshed every 15
            minutes at best, and often later, so the newest warnings may not be here yet.{' '}
          </>
        )}
        <a href={SAWS_MARINE_URL} target="_blank" rel="noreferrer">
          SAWS marine page
        </a>
      </p>
    </div>
  )
}

function reasonText(r: Reason, units: UnitPreferences, rangeKm: number): string {
  const where = (w: 'coast' | 'offshore') => (w === 'coast' ? 'at the coast' : `within ${rangeKm} km out`)
  switch (r.kind) {
    case 'warning':
      return `SAWS ${r.event} warning in force`
    case 'wind':
      return `Wind ${formatWind(r.value, units.wind)}, above your ${formatWind(r.limit, units.wind)}`
    case 'gusts':
      return `Gusts ${formatWind(r.value, units.wind)}, above your ${formatWind(r.limit, units.wind)}`
    case 'waves':
      return `Waves ${formatWaveHeight(r.value, units)} ${where(r.where)}, above your ${formatWaveHeight(r.limit, units)}`
    case 'period':
      return `Wave period ${r.value.toFixed(0)} s ${where(r.where)}, shorter than your ${r.limit} s`
    case 'dark':
      return 'Before sunrise or after sunset'
  }
}

const MISSING_TEXT: Record<HourCheck['missing'][number], string> = {
  wind: 'wind',
  gusts: 'gusts',
  waves: 'wave height at the coast',
  period: 'wave period',
  offshore: 'open-sea waves',
  daylight: 'sunrise and sunset',
}

const seconds = (v: number | null) => (v === null ? NO_DATA : `${v.toFixed(0)} s`)
const from = (deg: number | null) => (deg === null ? '' : ` from ${compassPoint(deg)}`)

const BEARING_TEXT = (deg: number) => compassPoint(deg)

function openText(open: OpenSea | 'none' | 'missing', units: UnitPreferences): string {
  if (open === 'none') return 'No open sea in range'
  if (open === 'missing') return NO_DATA
  return `${formatWaveHeight(open.waveHeight, units)} · ${seconds(open.wavePeriod)}${from(open.waveDirection)}`
}

function HourDetail({
  check,
  units,
  when,
  limits,
  opinion,
  onRetryOpinion,
}: {
  check: HourCheck
  units: UnitPreferences
  limits: FishingLimits
  when: (d: Date) => string
  opinion: Load<SecondOpinion>
  onRetryOpinion: () => void
}) {
  const h: MarineHour = check.hour
  const rangeKm = limits.rangeKm
  return (
    <div className={styles.detail} aria-live="polite">
      <p className={styles.detailHead}>
        <span className={styles.mono}>{when(h.time)}</span>{' '}
        <strong data-status={check.status}>{STATUS_TEXT[check.status]}</strong>
      </p>
      {check.reasons.length > 0 && (
        <ul className={styles.reasons}>
          {check.reasons.map((r, i) => (
            <li key={i}>{reasonText(r, units, rangeKm)}</li>
          ))}
        </ul>
      )}
      {check.missing.length > 0 && (
        <p className={styles.note}>No value from the model for: {check.missing.map((m) => MISSING_TEXT[m]).join(', ')}.</p>
      )}
      <dl className={styles.facts}>
        <div>
          <dt>Wind</dt>
          <dd className={styles.mono}>
            {formatWind(h.wind, units.wind)}
            {from(h.windDirection)}
          </dd>
        </div>
        <div>
          <dt>Gusts</dt>
          <dd className={styles.mono}>{formatWind(h.gusts, units.wind)}</dd>
        </div>
        <div>
          <dt>Open sea, roughest within {rangeKm} km</dt>
          <dd className={styles.mono}>
            {openText(check.open, units)}
            {typeof check.open === 'object' && (
              <span className={styles.muted}>
                {' '}
                ({check.open.ringKm} km {BEARING_TEXT(check.open.bearing)})
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt>Waves at the coast</dt>
          <dd className={styles.mono}>
            {formatWaveHeight(h.waveHeight, units)} · {seconds(h.wavePeriod)}
            {from(h.waveDirection)}
          </dd>
        </div>
        <div>
          <dt>Swell</dt>
          <dd className={styles.mono}>
            {formatWaveHeight(h.swellHeight, units)} · {seconds(h.swellPeriod)}
            {from(h.swellDirection)}
          </dd>
        </div>
        <div>
          <dt>Wind waves</dt>
          <dd className={styles.mono}>{formatWaveHeight(h.windWaveHeight, units)}</dd>
        </div>
        <div>
          <dt>Surface current</dt>
          <dd className={styles.mono}>
            {h.currentSpeed === null
              ? NO_DATA
              : `${convertWind(h.currentSpeed, units.wind).toFixed(1)} ${UNIT_LABELS.wind[units.wind]}`}
            {h.currentDirection === null ? '' : ` towards ${compassPoint(h.currentDirection)}`}
          </dd>
        </div>
        <div>
          <dt>Sea temperature</dt>
          <dd className={styles.mono}>{formatTemperature(h.seaTemperature, units.temperature)}</dd>
        </div>
        <div>
          <dt>Visibility</dt>
          <dd className={styles.mono}>{formatVisibility(h.visibility, units)}</dd>
        </div>
      </dl>
      <OpinionPanel
        state={opinion}
        hour={opinion.status === 'ready' ? opinion.data.hours.find((o) => o.time.getTime() === h.time.getTime()) : undefined}
        units={units}
        limits={limits}
        onRetry={onRetryOpinion}
      />
    </div>
  )
}

function OpinionPanel({
  state,
  hour,
  units,
  limits,
  onRetry,
}: {
  state: Load<SecondOpinion>
  hour: SecondOpinionHour | undefined
  units: UnitPreferences
  limits: FishingLimits
  onRetry: () => void
}) {
  const over = (value: number | null, limit: number, text: (v: number) => string) =>
    value !== null && value > limit ? <strong className={styles.over}> above your {text(limit)}</strong> : null
  return (
    <section aria-labelledby="opinion-heading" className={styles.opinion}>
      <h4 id="opinion-heading" className={styles.opinionTitle}>
        Second opinion: GFS and WW3{' '}
        <span className={styles.blockQualifier}>the NOAA models behind free forecasts such as Windfinder’s</span>
      </h4>
      {state.status === 'loading' && <p className={styles.note}>Loading GFS wind and WW3 waves…</p>}
      {state.status === 'error' && (
        <p className={styles.note}>
          {state.message} Tempest’s own forecast above is unaffected.{' '}
          <button type="button" className={styles.textButton} onClick={onRetry}>
            Try again
          </button>
        </p>
      )}
      {state.status === 'ready' &&
        (hour ? (
          <dl className={styles.facts}>
            <div>
              <dt>GFS wind</dt>
              <dd className={styles.mono}>
                {formatWind(hour.wind, units.wind)}
                {from(hour.windDirection)}
                {over(hour.wind, limits.wind, (v) => formatWind(v, units.wind))}
              </dd>
            </div>
            <div>
              <dt>GFS gusts</dt>
              <dd className={styles.mono}>
                {formatWind(hour.gusts, units.wind)}
                {over(hour.gusts, limits.gusts, (v) => formatWind(v, units.wind))}
              </dd>
            </div>
            <div>
              <dt>WW3 waves</dt>
              <dd className={styles.mono}>
                {state.data.wavePoint ? (
                  <>
                    {formatWaveHeight(hour.waveHeight, units)} · {seconds(hour.wavePeriod)}
                    {from(hour.waveDirection)}
                    {over(hour.waveHeight, limits.waveHeight, (v) => formatWaveHeight(v, units))}
                  </>
                ) : (
                  'No WW3 sea cell near here'
                )}
              </dd>
            </div>
          </dl>
        ) : (
          <p className={styles.note}>GFS has no values for this hour.</p>
        ))}
      <p className={styles.note}>
        A different pair of models for the same spot, for comparison only: your limits are checked against Tempest’s
        forecast above. WW3 works on cells about 25 km wide, so near the coast it shows the open sea rather than the
        bay. When the two disagree, plan for the rougher one.
      </p>
    </section>
  )
}

function DayBlock({
  day,
  label,
  units,
  tz,
  onHours,
}: {
  day: DaySummary
  label: string
  units: UnitPreferences
  tz: string
  onHours: () => void
}) {
  return (
    <article className={styles.day} aria-labelledby={`day-${day.key}`}>
      <div className={styles.dayHead}>
        <h3 id={`day-${day.key}`} className={styles.dayName}>
          {label}
        </h3>
        <span className={styles.badge} data-status={day.status}>
          {DAY_STATUS[day.status]}
        </span>
      </div>
      <p className={styles.dayAnswer}>
        {day.best ? (
          <>
            {windowText(day, units, tz)}
            <span className={styles.dayHours}> {day.best.hours} h</span>
          </>
        ) : (
          'No window'
        )}
      </p>
      <p className={styles.dayLine}>
        {dayLine(day, units, tz)}
        {day.endsAt && (
          <strong className={styles.dayEnds}> The forecast ends at {formatHour(day.endsAt, tz, units.clock)}.</strong>
        )}
        {!day.best && day.wind && <span className="visually-hidden"> (daylight hours)</span>}
      </p>
      <button type="button" className={`${styles.textButton} ${styles.dayMore}`} onClick={onHours}>
        Hour by hour{' '}
        <span className="visually-hidden">from {label}</span>
      </button>
    </article>
  )
}

/** Days 4 to 7: the same answer in one row each, marked as less certain. */
function LaterDays({
  days,
  units,
  tz,
  now,
  onHours,
}: {
  days: DaySummary[]
  units: UnitPreferences
  tz: string
  now: Date
  onHours: (key: string) => void
}) {
  return (
    <section aria-labelledby="later-heading" className={styles.card}>
      <h3 id="later-heading" className={styles.blockTitle}>
        Later this week <span className={styles.blockQualifier}>less certain</span>
      </h3>
      <p className={styles.note}>
        Wind and sea this far ahead often change. Use these days to plan, and check again the day
        before: SAWS may not have issued its warnings for them yet.
      </p>
      <ol className={styles.later}>
        {days.map((d) => {
          const label = relativeDay(d.first, tz, now)
          return (
            <li key={d.key} className={styles.laterRow}>
              <span className={styles.dayName}>{label}</span>
              <span className={styles.laterAnswer}>
                {d.best ? (
                  <>
                    {windowText(d, units, tz)} <span className={styles.dayHours}>{d.best.hours} h</span>
                  </>
                ) : (
                  'No window'
                )}
              </span>
              <span className={styles.laterStatus}>{DAY_STATUS[d.status]}</span>
              <span className={styles.dayLine}>{dayLine(d, units, tz)}</span>
              <button type="button" className={styles.textButton} onClick={() => onHours(d.key)}>
                Hour by hour{' '}
        <span className="visually-hidden">from {label}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
