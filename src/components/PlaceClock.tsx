import { useNow } from '../app/useNow'
import { useSelection } from '../app/selectionContext'
import { useUnits } from '../app/unitsContext'
import { useLocationTimeZone } from '../features/timeline/useLocationTimeZone'
import { formatClock, formatDay, zoneAbbreviation } from '../utils/time'
import styles from './PlaceClock.module.css'

/** The selected place's local time, with UTC (the reference for model runs) beside it. */
export function PlaceClock() {
  const now = useNow()
  const { units } = useUnits()
  const { selected } = useSelection()
  const tz = useLocationTimeZone()
  const local = selected !== null && tz !== 'UTC'
  return (
    <div className={styles.clock}>
      {local && (
        <time className={styles.local} dateTime={now.toISOString()} title="Local time at the selected place">
          <span className={styles.date}>{formatDay(now, tz)}</span> {formatClock(now, tz, units.clock)}{' '}
          <span className={styles.zone}>{zoneAbbreviation(now, tz)}</span>
        </time>
      )}
      <time className={local ? styles.utc : styles.local} dateTime={now.toISOString()}>
        {!local && <span className={styles.date}>{formatDay(now, 'UTC')} </span>}
        {formatClock(now, 'UTC', '24h')} <abbr title="Coordinated Universal Time">UTC</abbr>
      </time>
    </div>
  )
}
