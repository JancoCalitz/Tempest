import { WARNING_SOURCES } from '../../services/warnings'
import type { MissingWarning } from '../../types/warnings'
import { formatDay } from '../../utils/time'
import styles from './MissingWarnings.module.css'

/** SAWS dates its warnings in South African time. */
const SAWS_TZ = 'Africa/Johannesburg'

const REASON: Record<MissingWarning['reason'], string> = {
  gone: 'details missing at SAWS',
  unread: 'could not be read just now',
}

/** Names the warnings SAWS lists that Tempest could not read, so a partial list never looks complete. */
export function MissingWarnings({ missing, effect }: { missing: MissingWarning[]; effect: string }) {
  if (missing.length === 0) return null
  const saws = WARNING_SOURCES.saws
  return (
    <div className={styles.missing}>
      <p>
        <strong>
          {missing.length === 1 ? '1 SAWS warning' : `${missing.length} SAWS warnings`} can’t be shown.
        </strong>{' '}
        {effect} Check{' '}
        <a href={saws.link} target="_blank" rel="noreferrer">
          {saws.authority}
        </a>
        .
      </p>
      <ul className={styles.list}>
        {missing.map((m) => (
          <li key={m.link}>
            {m.event}
            {m.region && `, ${m.region}`}, issued {formatDay(m.published, SAWS_TZ)}: {REASON[m.reason]}
          </li>
        ))}
      </ul>
      <p className={styles.hint}>
        Some may have ended already.
        {missing.some((m) => m.region) && ' A warning filed under one province can also cover its neighbours.'}
      </p>
    </div>
  )
}
