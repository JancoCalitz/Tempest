import { Button } from './Button'
import { PlayIcon, StepBackIcon, StepForwardIcon } from './icons'
import styles from './TimelineBar.module.css'

/**
 * Forecast/observation time control. Until a time series is loaded every
 * control is disabled and the readout says why, instead of showing a
 * made-up time axis.
 */
export function TimelineBar() {
  return (
    <section className={styles.bar} aria-label="Timeline">
      <div className={styles.controls}>
        <Button variant="quiet" size="sm" icon disabled aria-label="Step back">
          <StepBackIcon />
        </Button>
        <Button variant="secondary" size="sm" icon disabled aria-label="Play">
          <PlayIcon />
        </Button>
        <Button variant="quiet" size="sm" icon disabled aria-label="Step forward">
          <StepForwardIcon />
        </Button>
      </div>

      <div className={styles.track} aria-hidden="true">
        <span className={styles.rule} />
      </div>

      <p className={styles.readout}>
        <span className={styles.time}>--:--</span>
        <span className={styles.note}>No time series loaded</span>
      </p>
    </section>
  )
}
