import { useId } from 'react'
import styles from './Segmented.module.css'

interface SegmentedProps<T extends string> {
  /** Accessible name of the group. */
  label: string
  options: { id: T; label: string }[]
  value: T
  onChange: (value: T) => void
}

/** One-of-many switch built on native radios: arrow keys, focus and form semantics come free. */
export function Segmented<T extends string>({ label, options, value, onChange }: SegmentedProps<T>) {
  const name = useId()
  return (
    <fieldset className={styles.group}>
      <legend className="visually-hidden">{label}</legend>
      {options.map((o) => (
        <label key={o.id} className={styles.option}>
          <input
            type="radio"
            name={name}
            value={o.id}
            checked={o.id === value}
            onChange={() => onChange(o.id)}
            className={styles.input}
          />
          <span className={styles.text}>{o.label}</span>
        </label>
      ))}
    </fieldset>
  )
}
