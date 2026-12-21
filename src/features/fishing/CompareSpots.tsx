import { useMemo, useState } from 'react'
import { useSavedPlaces } from '../../app/savedPlacesContext'
import { placeKey } from '../../app/savedPlacesStorage'
import { useNow } from '../../app/useNow'
import { useUnits } from '../../app/unitsContext'
import { Button } from '../../components/Button'
import { EmptyState, LoadingState } from '../../components/States'
import { WorkspaceMessage } from '../../components/WorkspaceMessage'
import type { Place } from '../../types/weather'
import { formatAge, relativeDay } from '../../utils/time'
import { MissingWarnings } from '../alerts/MissingWarnings'
import { PickerStatus, PlacePicker } from '../compare/PlacePicker'
import { placeLabel } from '../search/place'
import { SourceNote } from '../weather/SourceNote'
import { compareDays } from './compareDays'
import { loadComparedSpots, saveComparedSpots } from './comparedSpotsStorage'
import { LATER_DAYS, SURE_DAYS, daySummaries } from './daySummary'
import { DAY_STATUS, dayLine, limitsSummary, windowText } from './dayText'
import { loadLimits, tideTurns } from './fishingRules'
import { sawsCovers, spotAlerts, spotChecks } from './spot'
import { useSawsCopy, useSpots, type SpotState } from './useSpots'
import page from './Fishing.module.css'
import styles from './CompareSpots.module.css'

/** Each spot costs about 28 Open-Meteo calls, so the number is kept small. */
const MAX_SPOTS = 4
const SAWS_MARINE_URL = 'https://www.weathersa.co.za/home/marine'

const isInland = (s: SpotState | undefined) => s?.status === 'ready' && s.marine.seaPoint === null

/** Saved spots side by side, day by day, against the user's own limits. */
export function CompareSpots({ onOpen }: { onOpen: (place: Place) => void }) {
  const { places } = useSavedPlaces()
  if (places.length < 2) {
    return (
      <WorkspaceMessage belowControls>
        <EmptyState level={2} title="Save two spots to compare">
          <p>
            Select a launch site and choose “Save place” under “This place”. With two or more saved, you can see which
            has the longest window within your limits each day.
          </p>
          <p>{places.length === 1 ? `Saved so far: ${placeLabel(places[0])}.` : 'Nothing saved yet.'}</p>
        </EmptyState>
      </WorkspaceMessage>
    )
  }
  return <Comparison places={places} onOpen={onOpen} />
}

function Comparison({ places, onOpen }: { places: Place[]; onOpen: (place: Place) => void }) {
  const { units } = useUnits()
  const now = useNow()
  const [limits] = useState(loadLimits)
  const [chosen, setChosen] = useState<string[]>(() => {
    const keys = places.map(placeKey)
    const kept = loadComparedSpots()
      .filter((k) => keys.includes(k))
      .slice(0, MAX_SPOTS)
    return kept.length >= 2 ? kept : keys.slice(0, MAX_SPOTS)
  })
  const [attempt, setAttempt] = useState(0)
  const [sawsAttempt, setSawsAttempt] = useState(0)

  // In saved-list order; choices for places removed since are simply ignored.
  const compared = useMemo(() => places.filter((p) => chosen.includes(placeKey(p))), [places, chosen])
  const active = compared.map(placeKey)
  const states = useSpots(compared, attempt)
  const stateOf = (p: Place) => states.get(placeKey(p))
  const covered = (p: Place) => {
    const s = stateOf(p)
    return sawsCovers(p, s?.status === 'ready' ? s.marine.seaPoint : null)
  }
  const saws = useSawsCopy(compared.some(covered), sawsAttempt)

  const spots = useMemo(
    () =>
      compared.flatMap((place) => {
        const key = placeKey(place)
        const s = states.get(key)
        if (s?.status !== 'ready' || s.marine.seaPoint === null) return []
        const alerts = saws.status === 'ready' ? spotAlerts(saws.copy, place, s.marine.seaPoint) : []
        const checks = spotChecks(s.marine, s.forecast.daily, limits, alerts, now)
        const tz = s.forecast.timezone
        const tides = tideTurns(checks.map((c) => c.hour))
        const days = daySummaries(checks, tides, tz, SURE_DAYS + LATER_DAYS)
        return [{ key, place, tz, source: s.marine.source, days }]
      }),
    [compared, states, saws, limits, now],
  )
  const days = useMemo(() => compareDays(spots, SURE_DAYS + LATER_DAYS), [spots])

  const names = (list: Place[]) => list.map(placeLabel).join(', ')
  const loading = compared.filter((p) => stateOf(p)?.status === 'loading')
  const failed = compared.filter((p) => stateOf(p)?.status === 'error')
  const inland = compared.filter((p) => isInland(stateOf(p)))
  const uncovered = spots.map((s) => s.place).filter((p) => !covered(p))
  // "Longest" only means something once everything being compared has loaded.
  const settled = loading.length === 0 && saws.status !== 'loading'

  const toggle = (key: string) => {
    const next = active.includes(key) ? active.filter((k) => k !== key) : [...active, key]
    setChosen(next)
    saveComparedSpots(next)
  }

  return (
    <div className={page.page}>
      <header className={page.headerText}>
        <h2 className={page.title}>Compare fishing spots</h2>
        <p className={page.subtitle}>
          The longest stretch within your limits each day, in each spot’s local time. Your limits:{' '}
          {limitsSummary(limits, units)}.
        </p>
      </header>

      <PlacePicker
        legend="Saved spots"
        places={places}
        active={active}
        max={MAX_SPOTS}
        onToggle={toggle}
        status={(key) => <SpotStatus state={states.get(key)} />}
      />

      {compared.length < 2 ? (
        <p className={page.note}>Choose at least two spots.</p>
      ) : (
        <>
          {failed.length > 0 && (
            <div className={styles.problem} role="alert">
              <p>
                No forecast for {names(failed)}. {errorText(stateOf(failed[0]))}
              </p>
              <Button size="sm" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </Button>
            </div>
          )}
          {saws.status === 'error' && (
            <div className={styles.problem} role="alert">
              <p>
                SAWS warnings could not be loaded, so they are <strong>not included below</strong>. Check the{' '}
                <a href={SAWS_MARINE_URL} target="_blank" rel="noreferrer">
                  SAWS marine page
                </a>
                .
              </p>
              <Button size="sm" onClick={() => setSawsAttempt((n) => n + 1)}>
                Try again
              </Button>
            </div>
          )}
          {saws.status === 'ready' && (
            <MissingWarnings missing={saws.copy.missing} effect="They may cover these spots, and are not included below." />
          )}
          {inland.length > 0 && (
            <p className={page.note}>
              No sea forecast for {names(inland)}: the marine model has no sea within reach.
            </p>
          )}
          {loading.length > 0 && <LoadingState label={`Loading ${names(loading)}`} />}
          {saws.status === 'loading' && (
            <p className={page.note} role="status">
              Checking SAWS warnings…
            </p>
          )}

          {days.length > 0 && (
            <div className={styles.days}>
              {days.map((d, i) => {
                const at = d.days.findIndex((x) => x !== null)
                return (
                  <section key={d.key} className={styles.day} aria-labelledby={`compare-${d.key}`}>
                    <h3 id={`compare-${d.key}`} className={styles.dayName}>
                      {relativeDay(d.days[at]!.first, spots[at].tz, now)}
                      {i >= SURE_DAYS && (
                        <>
                          {' '}
                          <span className={styles.qualifier}>less certain</span>
                        </>
                      )}
                    </h3>
                    <ul className={styles.spots}>
                      {spots.map((s, k) => {
                        const day = d.days[k]
                        const longest = settled && d.longest.includes(s.key)
                        return (
                          <li key={s.key} className={styles.spot} data-longest={longest || undefined}>
                            <button
                              type="button"
                              className={`${page.textButton} ${styles.name}`}
                              onClick={() => onOpen(s.place)}
                            >
                              {placeLabel(s.place)} <span className="visually-hidden">(open this spot)</span>
                            </button>
                            <span className={styles.answer}>
                              {day?.best ? (
                                <>
                                  {windowText(day, units, s.tz)}{' '}
                                  <span className={page.dayHours}>{day.best.hours} h</span>
                                </>
                              ) : day ? (
                                'No window'
                              ) : (
                                'No daylight left'
                              )}
                            </span>
                            <span className={styles.status}>
                              {day && DAY_STATUS[day.status]}{' '}
                              {longest && <strong className={styles.longest}>Longest window</strong>}
                            </span>
                            <span className={styles.line}>{day && dayLine(day, units, s.tz)}</span>
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                )
              })}
            </div>
          )}

          {spots.length > 0 && (
            <>
              <p className={page.note}>
                “Longest window” counts hours within your limits; it does not say which spot is calmest or safest. Wind
                and sea more than three days ahead often change, and SAWS may not have issued its warnings for those
                days yet.
                {saws.status === 'ready' &&
                  ` SAWS warnings ${saws.copy.via === 'relay' ? 'read' : 'copied'} ${formatAge(saws.copy.retrievedAt)}.`}
                {uncovered.length > 0 && ` Tempest has no official marine warnings for ${names(uncovered)}.`}
              </p>
              <SourceNote source={spots[0].source} />
            </>
          )}
        </>
      )}
    </div>
  )
}

const errorText = (s: SpotState | undefined) => (s?.status === 'error' ? s.message : '')

function SpotStatus({ state }: { state: SpotState | undefined }) {
  if (state?.status === 'loading') return <PickerStatus>Loading…</PickerStatus>
  if (state?.status === 'error') return <PickerStatus error>Unavailable</PickerStatus>
  if (isInland(state)) return <PickerStatus>No sea here</PickerStatus>
  return null
}
