import { useId } from 'react'
import styles from './SearchField.module.css'

interface SearchFieldProps {
  floating?: boolean
}

/**
 * Location search. Disabled until geocoding is connected — the hint says so
 * rather than leaving a field that silently does nothing.
 */
export function SearchField({ floating = false }: SearchFieldProps) {
  const hintId = useId()
  return (
    <div className={`${styles.field} ${floating ? styles.floating : ''}`}>
      <label className="visually-hidden" htmlFor={`${hintId}-input`}>
        Search places
      </label>
      <input
        id={`${hintId}-input`}
        className={styles.input}
        type="search"
        placeholder="Search places"
        autoComplete="off"
        disabled
        aria-describedby={hintId}
      />
      <span id={hintId} className={styles.hint}>
        Available once live weather is connected
      </span>
    </div>
  )
}
