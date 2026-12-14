import { useId } from 'react'
import { setGlobeQuality, useGlobeQuality, type GlobeQuality } from '../globe/globeQuality'
import styles from './UnitsSettings.module.css'

const OPTIONS: { value: GlobeQuality; label: string }[] = [
  { value: 'standard', label: 'Standard' },
  { value: 'reduced', label: 'Reduced' },
]

/** Globe rendering detail. Saved in this browser only. */
export function GlobeQualitySetting() {
  const quality = useGlobeQuality()
  const id = useId()
  return (
    <div className={styles.settings}>
      <fieldset className={styles.group} aria-describedby={`${id}-hint`}>
        <legend className={styles.legend}>Globe detail</legend>
        <div className={styles.options}>
          {OPTIONS.map(({ value, label }) => (
            <label key={value} className={styles.option}>
              <input
                type="radio"
                name={`${id}-quality`}
                value={value}
                checked={quality === value}
                onChange={() => setGlobeQuality(value)}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p id={`${id}-hint`} className={styles.presets}>
        Reduced draws at lower resolution with coarser map tiles and no day/night shading or atmosphere. Use it if the
        globe feels slow or drains the battery.
      </p>
    </div>
  )
}
