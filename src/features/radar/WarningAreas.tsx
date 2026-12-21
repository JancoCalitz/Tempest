import { useId } from 'react'
import { useNow } from '../../app/useNow'
import { Button } from '../../components/Button'
import { Section } from '../../components/Section'
import { WARNING_SOURCES } from '../../services/warnings'
import { formatAge } from '../../utils/time'
import { MissingWarnings } from '../alerts/MissingWarnings'
import { useLayers } from '../layers/layersContext'
import styles from './Radar.module.css'

/** Switch for official warning areas on the globe, with what was loaded and when. */
export function WarningAreas() {
  const { warningAreas, setWarningAreas, retry } = useLayers()
  const now = useNow()
  const id = useId()
  const on = warningAreas.status !== 'off'
  const saws = WARNING_SOURCES.saws

  let status: string
  if (warningAreas.status === 'off') status = 'South Africa'
  else if (warningAreas.status === 'loading') status = 'Loading…'
  else if (warningAreas.status === 'error') status = 'Unavailable'
  else {
    const { alerts, missing } = warningAreas.copy
    status = alerts.length > 0 ? `${alerts.length} in force` : missing.length > 0 ? 'None readable in force' : 'None in force'
    if (missing.length > 0) status += `, ${missing.length} missing`
  }

  return (
    <Section heading="Official warnings">
      <div className={styles.layer}>
        <label htmlFor={id} className={styles.layerName}>
          SAWS warning areas
        </label>
        <span className={styles.status} id={`${id}-status`}>
          {status}
        </span>
        <input
          id={id}
          type="checkbox"
          role="switch"
          className={styles.switch}
          checked={on}
          onChange={(e) => setWarningAreas(e.target.checked)}
          aria-describedby={`${id}-status`}
        />
      </div>
      {warningAreas.status === 'error' && (
        <div className={styles.problem} role="alert">
          <p className={styles.small}>
            {warningAreas.message} Check{' '}
            <a href={saws.link} target="_blank" rel="noreferrer">
              {saws.authority}
            </a>{' '}
            directly.
          </p>
          <Button size="sm" onClick={retry}>
            Try again
          </Button>
        </div>
      )}
      {warningAreas.status === 'ready' && (
        <>
          {warningAreas.copy.alerts.length > 0 && (
            <ul className={styles.warningList}>
              {warningAreas.copy.alerts.map((a) => (
                <li key={a.id}>
                  <span className={styles.warningSwatch} aria-hidden="true" />
                  {a.event}
                  {a.level ? ` · ${a.level}` : ''}
                </li>
              ))}
            </ul>
          )}
          <MissingWarnings missing={warningAreas.copy.missing} effect="They are not outlined on the globe." />
          <p className={styles.small}>
            Outlined in coral on the globe. Select a place to see the full warning for it on Explore.
          </p>
          <p className={styles.source}>
            Source:{' '}
            <a href={saws.link} target="_blank" rel="noreferrer">
              {saws.authority}
            </a>{' '}
            · SAWS read {formatAge(warningAreas.copy.retrievedAt, now)} · {saws.attribution}
          </p>
        </>
      )}
    </Section>
  )
}
