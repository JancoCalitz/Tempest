import type { ReactNode } from 'react'
import { placeKey } from '../../app/savedPlacesStorage'
import type { Place } from '../../types/weather'
import { placeLabel, placeSubtitle } from '../search/place'
import styles from './PlacePicker.module.css'

interface PlacePickerProps {
  legend: string
  places: Place[]
  /** Keys of the ticked places, in saved-list order. */
  active: string[]
  max: number
  onToggle: (key: string) => void
  /** Chart key beside each place: its colour and line style. */
  series?: readonly { color: string; line: string }[]
  /** Worded state of a ticked place, such as "Loading…". */
  status: (key: string) => ReactNode
}

/** Checkboxes for choosing which saved places to compare. */
export function PlacePicker({ legend, places, active, max, onToggle, series, status }: PlacePickerProps) {
  return (
    <fieldset className={styles.picker}>
      <legend className={styles.legend}>
        {legend} <span className={styles.hint}>up to {max}</span>
      </legend>
      <ul className={styles.places}>
        {places.map((p) => {
          const key = placeKey(p)
          const index = active.indexOf(key)
          const checked = index >= 0
          const mark = checked ? series?.[index] : undefined
          return (
            <li key={key}>
              <label className={styles.place}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!checked && active.length >= max}
                  onChange={() => onToggle(key)}
                />
                {series && (
                  <span
                    className={styles.swatch}
                    data-line={mark?.line}
                    style={mark ? { ['--swatch' as string]: mark.color } : undefined}
                    aria-hidden="true"
                  />
                )}
                <span className={styles.name}>{placeLabel(p)}</span>
                {placeSubtitle(p) && <span className={styles.sub}>{placeSubtitle(p)}</span>}
                {checked && status(key)}
              </label>
            </li>
          )
        })}
      </ul>
    </fieldset>
  )
}

export function PickerStatus({ error = false, children }: { error?: boolean; children: ReactNode }) {
  return (
    <span className={styles.status} data-error={error || undefined}>
      {children}
    </span>
  )
}
