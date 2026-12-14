import { useEffect, useMemo, useState } from 'react'
import { placeKey } from '../../app/savedPlacesStorage'
import { useSelection } from '../../app/selectionContext'
import { useNow } from '../../app/useNow'
import { useUnits } from '../../app/unitsContext'
import { EmptyState, ErrorState, LoadingState } from '../../components/States'
import { WorkspaceMessage } from '../../components/WorkspaceMessage'
import { scrollRegion } from '../../components/scrollRegion'
import { MARINE_HOURS, fetchMarine, fetchSecondOpinion } from '../../services/marine'
import { WeatherServiceError } from '../../services/openMeteo'
import { WARNING_SOURCES, candidateSources, fetchSawsCopy, sawsAlertsAt } from '../../services/warnings'
import type { MarineForecast, MarineHour, SecondOpinion, SecondOpinionHour } from '../../types/marine'
import type { OfficialAlert } from '../../types/warnings'
import type { Forecast, Place } from '../../types/weather'
import { formatLatLon } from '../../utils/geo'
import { formatAge, formatHour, relativeDay } from '../../utils/time'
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
import { placeLabel, placeSubtitle } from '../search/place'
import { SourceNote } from '../weather/SourceNote'
import { WeatherStatus } from '../weather/WeatherStatus'
import { LimitsForm } from './LimitsForm'
import { SolunarTimes } from './SolunarTimes'
import {
  checkHour,
  isMarineWarning,
  loadLimits,
  openSea,
  saveLimits,
  tideTurns,
  windows,
  type FishingLimits,
  type HourCheck,
  type HourStatus,
  type OpenSea,
  type Reason,
} from './fishingRules'
import styles from './Fishing.module.css'

const SAWS_MARINE_URL = 'https://www.weathersa.co.za/home/marine'
const SANHO_URL = 'https://www.sanho.co.za/'
const NSRI_URL = 'https://www.nsri.org.za/'
/** Beyond this, the sea forecast point may not reflect the chosen spot. */
const FAR_KM = 25

const STATUS_TEXT: Record<HourStatus, string> = {
  within: 'Within your limits',
  outside: 'Outside your limits',
  warning: 'SAWS marine warning',
  unknown: 'Cannot check: data missing',
}

/** Sea conditions against the user's own limits, for the selected place. */
export function FishingWorkspace() {
  const { selected } = useSelection()
  return (
    <WeatherStatus
      level={2}
      idle={
        <WorkspaceMessage>
          <EmptyState level={2} title="Choose a launch site">
            <p>
              Search for a harbour or coastal town above, or select a point at sea on the Explore globe, to check the
              next {MARINE_HOURS} hours of wind, waves and swell against your own limits.
            </p>
          </EmptyState>
        </WorkspaceMessage>
      }
      wrap={(node) => <WorkspaceMessage>{node}</WorkspaceMessage>}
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

type WarningsLoad = { status: 'uncovered' } | Load<{ alerts: OfficialAlert[]; retrievedAt: Date; via: 'relay' | 'copy' }>

/** SAWS warnings covering the place or its sea point (marine areas reach offshore). */
function useSawsWarnings(place: Place, seaPoint: { lat: number; lon: number } | null, attempt: number): WarningsLoad {
  const { lat, lon } = place
  const seaLat = seaPoint?.lat ?? null
  const seaLon = seaPoint?.lon ?? null
  const covered =
    candidateSources(place).includes('saws') ||
    (seaLat !== null && seaLon !== null && candidateSources({ lat: seaLat, lon: seaLon }).includes('saws'))
  const key = `${lat},${lon},${seaLat},${seaLon}#${attempt}`
  const [result, setResult] = useState<{ key: string; state: WarningsLoad } | null>(null)
  useEffect(() => {
    if (!covered) return
    const controller = new AbortController()
    fetchSawsCopy(controller.signal).then(
      (copy) => {
        const points = [{ lat, lon }, ...(seaLat !== null && seaLon !== null ? [{ lat: seaLat, lon: seaLon }] : [])]
        const byId = new Map<string, OfficialAlert>()
        for (const p of points) for (const a of sawsAlertsAt(copy, p.lat, p.lon)) byId.set(a.id, a)
        setResult({ key, state: { status: 'ready', data: { alerts: [...byId.values()], retrievedAt: copy.retrievedAt, via: copy.via } } })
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

  return (
    <div className={styles.page}>
      <header className={styles.headerText}>
        <h2 className={styles.title}>{placeLabel(place)}</h2>
        <p className={styles.subtitle}>
          {placeSubtitle(place) ? `${placeSubtitle(place)} · ` : ''}
          Sea forecast for the next {MARINE_HOURS} hours, checked against your limits. Times are local (
          {forecast.timezoneAbbreviation}).
        </p>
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

  // From the current hour on.
  const hours = useMemo(() => marine.hours.filter((h) => h.time.getTime() > now.getTime() - 3_600_000), [marine, now])
  const checks = useMemo(() => {
    const start = marine.hours.length - hours.length
    return hours.map((h, k) =>
      checkHour(h, limits, forecast.daily, alerts, openSea(marine.offshore, start + k, limits.rangeKm)),
    )
  }, [marine, hours, limits, forecast.daily, alerts])
  const spans = useMemo(() => windows(checks), [checks])
  const tides = useMemo(() => tideTurns(hours), [hours])
  const [picked, setPicked] = useState<number | null>(null)
  const firstWindow = spans.length ? checks.findIndex((c) => c.hour.time.getTime() === spans[0].start.getTime()) : 0
  const selectedIndex = picked !== null && picked < checks.length ? picked : Math.max(0, firstWindow)
  const current = checks[selectedIndex]

  const when = (d: Date) => `${relativeDay(d, tz, now)} ${formatHour(d, tz, units.clock)}`
  const sea = marine.seaPoint!

  return (
    <>
      <section aria-labelledby="marine-warnings-heading" className={styles.block}>
        <h3 id="marine-warnings-heading" className={styles.blockTitle}>
          Official warnings
        </h3>
        <MarineWarnings state={warnings} when={when} onRetry={() => setWarningsAttempt((n) => n + 1)} />
      </section>

      <section aria-labelledby="limits-heading" className={styles.block}>
        <h3 id="limits-heading" className={styles.blockTitle}>
          Your limits
        </h3>
        <LimitsForm limits={limits} onChange={setLimits} />
      </section>

      <section aria-labelledby="hours-heading" className={styles.block}>
        <h3 id="hours-heading" className={styles.blockTitle}>
          Next {checks.length} hours <span className={styles.blockQualifier}>model forecast</span>
        </h3>
        <p className={styles.summary}>
          {spans.length === 0 ? (
            <>No stretch of two or more hours is within your limits in the next {checks.length} hours.</>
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
        <HourStrip checks={checks} selected={selectedIndex} onSelect={setPicked} tz={tz} now={now} units={units} />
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
        <details className={styles.tableToggle}>
          <summary>Table: hour by hour</summary>
          <div className={styles.scroll} {...scrollRegion('Hour-by-hour sea conditions')}>
            <HourTable checks={checks} units={units} when={when} rangeKm={limits.rangeKm} />
          </div>
        </details>
      </section>

      <section aria-labelledby="tides-heading" className={styles.block}>
        <h3 id="tides-heading" className={styles.blockTitle}>
          Tides <span className={styles.blockQualifier}>approximate, not for navigation</span>
        </h3>
        {tides.length === 0 ? (
          <p className={styles.note}>The model sent no sea-level values to find high and low water.</p>
        ) : (
          <ul className={styles.tides}>
            {tides.map((t) => (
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
          From the model’s hourly sea level (tide plus storm surge, relative to mean sea level), so times are within
          about half an hour and heights are rough. Use the{' '}
          <a href={SANHO_URL} target="_blank" rel="noreferrer">
            SA Navy Hydrographic Office
          </a>{' '}
          tide tables, or your national tide tables, for anything that matters.
        </p>
      </section>

      <section aria-labelledby="solunar-heading" className={styles.block}>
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

      <section aria-labelledby="sea-notes-heading" className={styles.block}>
        <h3 id="sea-notes-heading" className={styles.blockTitle}>
          About this forecast
        </h3>
        <div className={styles.notes}>
          <p>
            Sea forecast point {formatLatLon(sea)}
            {marine.distanceKm !== null && <>, {Math.round(marine.distanceKm)} km from the selected point</>}.
            {marine.distanceKm !== null && marine.distanceKm > FAR_KM && (
              <strong className={styles.far}>
                {' '}
                That is far enough that conditions at your launch may differ a lot.
              </strong>
            )}{' '}
            Wind is from the weather model’s nearest sea cell ({formatLatLon(marine.windPoint)}).
          </p>
          <p>
            The sea forecast point is the nearest sea cell, which in a bay or behind a headland can be much calmer than
            the open sea a boat heads into. Tempest also samples the sea 10, 20 and 40 km out in eight directions, and
            checks your wave limits against the roughest of those within the distance you go, as well as at the coast.
            {marine.offshore.length === 0 && <strong className={styles.far}> No open-sea points were found around this spot, so only the coastal cell is checked.</strong>}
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
        <SourceNote source={marine.source} />
      </section>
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
  const { alerts, retrievedAt, via } = state.data
  return (
    <div className={styles.warnings}>
      {alerts.length === 0 ? (
        <p className={styles.none}>No SAWS warning covers this place or its sea forecast point.</p>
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

function HourStrip({
  checks,
  selected,
  onSelect,
  tz,
  now,
  units,
}: {
  checks: HourCheck[]
  selected: number
  onSelect: (i: number) => void
  tz: string
  now: Date
  units: UnitPreferences
}) {
  // Group by local day for the labels.
  const days: { label: string; items: { check: HourCheck; index: number }[] }[] = []
  checks.forEach((check, index) => {
    const label = relativeDay(check.hour.time, tz, now)
    if (days.at(-1)?.label !== label) days.push({ label, items: [] })
    days.at(-1)!.items.push({ check, index })
  })
  return (
    <div className={styles.stripWrap}>
      <div className={styles.strip} {...scrollRegion('Hours against your limits')}>
        {days.map((d) => (
          <div key={d.label} className={styles.stripDay} role="group" aria-label={d.label}>
            <span className={styles.stripDayLabel} aria-hidden="true">
              {d.label}
            </span>
            <div className={styles.stripCells}>
              {d.items.map(({ check, index }) => {
                const time = formatHour(check.hour.time, tz, units.clock)
                return (
                  <button
                    key={index}
                    type="button"
                    className={styles.cell}
                    data-status={check.status}
                    aria-pressed={index === selected}
                    aria-label={`${d.label} ${time}: ${STATUS_TEXT[check.status]}`}
                    onClick={() => onSelect(index)}
                  >
                    <span className={styles.cellMark} aria-hidden="true" />
                    <span className={styles.cellTime} aria-hidden="true">
                      {time.replace(/:00$/, '')}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      <ul className={styles.key} aria-label="Key">
        {(['within', 'outside', 'warning', 'unknown'] as const).map((s) => (
          <li key={s}>
            <span className={styles.cellMark} data-status={s} aria-hidden="true" />
            {STATUS_TEXT[s]}
          </li>
        ))}
      </ul>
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

function HourTable({
  checks,
  units,
  when,
  rangeKm,
}: {
  checks: HourCheck[]
  units: UnitPreferences
  when: (d: Date) => string
  rangeKm: number
}) {
  return (
    <table className={styles.table}>
      <caption className="visually-hidden">Sea conditions and your limits, hour by hour</caption>
      <thead>
        <tr>
          <th scope="col">Time</th>
          <th scope="col">Your limits</th>
          <th scope="col">Wind / gusts</th>
          <th scope="col">Open sea ≤ {rangeKm} km</th>
          <th scope="col">Waves at the coast</th>
          <th scope="col">Swell</th>
          <th scope="col">Why</th>
        </tr>
      </thead>
      <tbody>
        {checks.map((c) => (
          <tr key={c.hour.time.getTime()}>
            <th scope="row" className={styles.mono}>
              {when(c.hour.time)}
            </th>
            <td>{STATUS_TEXT[c.status]}</td>
            <td className={styles.mono}>
              {formatWind(c.hour.wind, units.wind, false)} / {formatWind(c.hour.gusts, units.wind)}
              {from(c.hour.windDirection)}
            </td>
            <td className={styles.mono}>{openText(c.open, units)}</td>
            <td className={styles.mono}>
              {formatWaveHeight(c.hour.waveHeight, units)} · {seconds(c.hour.wavePeriod)}
            </td>
            <td className={styles.mono}>
              {formatWaveHeight(c.hour.swellHeight, units)} · {seconds(c.hour.swellPeriod)}
              {from(c.hour.swellDirection)}
            </td>
            <td className={styles.why}>{c.reasons.map((r) => reasonText(r, units, rangeKm)).join('; ') || '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
