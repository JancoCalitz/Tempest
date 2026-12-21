import { useState } from 'react'
import { useNow } from '../../app/useNow'
import { useUnits } from '../../app/unitsContext'
import { Button } from '../../components/Button'
import { WARNING_SOURCES, WMO_MEMBERS_URL } from '../../services/warnings'
import type { OfficialAlert, SourceOutcome } from '../../types/warnings'
import type { Place } from '../../types/weather'
import { formatAge, formatClock, formatDay, zoneAbbreviation } from '../../utils/time'
import { useWarnings } from './useWarnings'
import { mentionsHail } from './mentionsHail'
import { MissingWarnings } from './MissingWarnings'
import styles from './OfficialWarnings.module.css'

interface OfficialWarningsProps {
  place: Place
  /** IANA timezone to show times in; UTC when unknown. */
  timeZone?: string
  /** Heading level for each alert's title. */
  level?: 'h3' | 'h4'
}

const CONNECTED = new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(
  Object.values(WARNING_SOURCES).map((s) => s.authority),
)

/**
 * Official warnings for a place, exactly as issued. Says plainly when no
 * connected service covers the place, rather than implying there is no risk.
 */
export function OfficialWarnings({ place, timeZone, level = 'h4' }: OfficialWarningsProps) {
  const [attempt, setAttempt] = useState(0)
  const state = useWarnings(place, attempt)
  const now = useNow()
  const tz = timeZone ?? place.timezone ?? 'UTC'

  if (state.status === 'loading') {
    return (
      <p className={styles.status} role="status">
        Checking official warnings…
      </p>
    )
  }

  if (state.outcomes.length === 0) {
    return (
      <div className={styles.uncovered}>
        <p>
          <strong>No official warning feed is connected for this location.</strong> This does not mean there are no
          warnings.
        </p>
        <p className={styles.note}>
          Tempest reads warnings only from {CONNECTED}. Check your national meteorological service:{' '}
          <a href={WMO_MEMBERS_URL} target="_blank" rel="noreferrer">
            WMO list of national services
          </a>
          .
        </p>
      </div>
    )
  }

  // Nothing in force anywhere: one quiet line per source, the fine print folded away.
  const quiet = state.outcomes.every(
    (o) => o.status === 'ok' && !o.missing?.length && o.alerts.every((a) => a.until && a.until <= now),
  )
  const disclaimer = (
    <p className={styles.note}>
      Tempest is not a warning authority. Always follow official warnings and local emergency guidance.
    </p>
  )
  return (
    <div className={styles.warnings}>
      {state.outcomes.map((o) => (
        <SourceBlock
          key={o.source.id}
          outcome={o}
          tz={tz}
          level={level}
          quiet={quiet}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      ))}
      {quiet ? (
        <details className={styles.about}>
          <summary>About these warnings</summary>
          {state.outcomes.map((o) => (
            <p key={o.source.id} className={styles.note}>
              {o.source.authority}: {o.source.attribution}
            </p>
          ))}
          {disclaimer}
        </details>
      ) : (
        disclaimer
      )}
    </div>
  )
}

function SourceBlock({
  outcome,
  tz,
  level,
  quiet,
  onRetry,
}: {
  outcome: SourceOutcome
  tz: string
  level: 'h3' | 'h4'
  /** No source has anything in force: show a single line and leave the attribution to the parent. */
  quiet: boolean
  onRetry: () => void
}) {
  const now = useNow()
  const { source } = outcome
  // Cached answers can outlive an alert: drop any whose stated end has passed.
  const alerts = outcome.status === 'ok' ? outcome.alerts.filter((a) => !a.until || a.until > now) : []
  const missing = outcome.status === 'ok' ? (outcome.missing ?? []) : []
  return (
    <section className={styles.source} aria-label={`Warnings from ${source.authority}`}>
      {outcome.status === 'error' ? (
        <div className={styles.problem} role="alert">
          <p>
            {outcome.message} Warnings for this location could not be checked; see{' '}
            <a href={source.link} target="_blank" rel="noreferrer">
              {source.authority}
            </a>
            .
          </p>
          <Button size="sm" onClick={onRetry}>
            Try again
          </Button>
        </div>
      ) : alerts.length === 0 && missing.length > 0 ? (
        <p className={styles.none}>
          None of the {source.authority} warnings Tempest could read cover this location.
        </p>
      ) : alerts.length === 0 ? (
        <p className={styles.none}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" focusable="false">
            <circle cx="8" cy="8" r="6.5" />
            <path d="M5 8.2l2 2 4-4.4" />
          </svg>
          <span>No active warnings from {source.authority} for this location.</span>
        </p>
      ) : (
        <ul className={styles.list}>
          {alerts.map((a) => (
            <li key={a.id}>
              <AlertItem alert={a} tz={tz} level={level} language={source.language} />
            </li>
          ))}
        </ul>
      )}
      <MissingWarnings missing={missing} effect="They may cover this location." />
      <p className={styles.note}>
        Source:{' '}
        <a href={source.link} target="_blank" rel="noreferrer">
          {source.authority}
        </a>
        {outcome.status === 'ok' && ` · checked ${formatAge(outcome.retrievedAt, now)}`}
        {!quiet && ` · ${source.attribution}`}
      </p>
    </section>
  )
}

function AlertItem({
  alert,
  tz,
  level: Heading,
  language,
}: {
  alert: OfficialAlert
  tz: string
  level: 'h3' | 'h4'
  language?: string
}) {
  const { units } = useUnits()
  const when = (d: Date) => `${formatDay(d, tz)} ${formatClock(d, tz, units.clock)} ${zoneAbbreviation(d, tz)}`
  const lang = language === 'German' ? 'de' : undefined
  const times: [string, Date | null][] = [
    ['Issued', alert.issued],
    ['From', alert.onset],
    [alert.untilLabel, alert.until],
  ]
  return (
    <article className={styles.alert}>
      <Heading className={styles.event} lang={lang}>
        {alert.event}
      </Heading>
      {mentionsHail(alert) && <p className={styles.tag}>Mentions hail</p>}
      {alert.headline && (
        <p className={styles.headline} lang={lang}>
          {alert.headline}
        </p>
      )}
      <dl className={styles.facts}>
        {alert.terms.map((t) => (
          <div key={t.label}>
            <dt>{t.label}</dt>
            <dd>{t.value}</dd>
          </div>
        ))}
        {times.map(([label, d]) =>
          d ? (
            <div key={label}>
              <dt>{label}</dt>
              <dd className={styles.time}>{when(d)}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {alert.area && (
        <p className={styles.area} lang={lang}>
          {alert.area}
        </p>
      )}
      {(alert.description || alert.instruction) && (
        <details className={styles.details}>
          <summary>Full text{language ? ` (in ${language}, as issued)` : ''}</summary>
          {alert.description && (
            <p className={styles.text} lang={lang}>
              {alert.description}
            </p>
          )}
          {alert.instruction && (
            <p className={styles.text} lang={lang}>
              {alert.instruction}
            </p>
          )}
        </details>
      )}
      <a className={styles.link} href={alert.link} target="_blank" rel="noreferrer">
        Official details
      </a>
    </article>
  )
}
