import { useId } from 'react'
import { useUnits } from '../../app/unitsContext'
import { IMPERIAL, METRIC, UNIT_LABELS, type UnitPreferences } from '../../utils/units'
import styles from './UnitsSettings.module.css'

const GROUPS: { key: keyof UnitPreferences; legend: string }[] = [
  { key: 'temperature', legend: 'Temperature' },
  { key: 'wind', legend: 'Wind' },
  { key: 'precipitation', legend: 'Precipitation' },
  { key: 'clock', legend: 'Clock' },
]

function same(a: UnitPreferences, b: UnitPreferences) {
  return GROUPS.every(({ key }) => a[key] === b[key])
}

/** Unit preferences. Saved in this browser only. */
export function UnitsSettings() {
  const { units, setUnits } = useUnits()
  const id = useId()

  return (
    <div className={styles.settings}>
      {GROUPS.map(({ key, legend }) => (
        <fieldset key={key} className={styles.group}>
          <legend className={styles.legend}>{legend}</legend>
          <div className={styles.options}>
            {Object.entries(UNIT_LABELS[key]).map(([value, label]) => (
              <label key={value} className={styles.option}>
                <input
                  type="radio"
                  name={`${id}-${key}`}
                  value={value}
                  checked={units[key] === value}
                  onChange={() => setUnits({ ...units, [key]: value })}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <p className={styles.presets}>
        Presets:{' '}
        <button type="button" className={styles.link} disabled={same(units, METRIC)} onClick={() => setUnits(METRIC)}>
          Metric
        </button>{' '}
        ·{' '}
        <button type="button" className={styles.link} disabled={same(units, IMPERIAL)} onClick={() => setUnits(IMPERIAL)}>
          Imperial
        </button>
      </p>
    </div>
  )
}
