import { useId, useState, type KeyboardEvent } from 'react'
import { useSelection } from '../../app/selectionContext'
import type { Place } from '../../types/weather'
import { placeSubtitle } from './place'
import { usePlaceSearch } from './usePlaceSearch'
import styles from './SearchField.module.css'

interface SearchFieldProps {
  /** Floating variant sits over the globe on mobile. */
  floating?: boolean
  /** Called after a place is chosen (e.g. to switch to a section that shows it). */
  onChosen?: (place: Place) => void
}

/**
 * Location search as an ARIA 1.2 combobox: type to search, arrow keys to
 * move, Enter to choose, Escape to close.
 */
export function SearchField({ floating = false, onChosen }: SearchFieldProps) {
  const { select } = useSelection()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const { state, retry } = usePlaceSearch(query)
  const id = useId()
  const listId = `${id}-list`

  const results = state.status === 'done' ? state.results : []
  const showPopup = open && state.status !== 'idle'

  const choose = (place: Place) => {
    select(place)
    setQuery(place.name ?? '')
    setOpen(false)
    setActive(-1)
    onChosen?.(place)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && results.length) {
      setOpen(true)
      setActive((i) => (i + 1) % results.length)
    } else if (e.key === 'ArrowUp' && results.length) {
      setOpen(true)
      setActive((i) => (i <= 0 ? results.length - 1 : i - 1))
    } else if (e.key === 'Enter' && showPopup && results.length) {
      choose(results[Math.max(active, 0)])
    } else if (e.key === 'Escape') {
      if (open) setOpen(false)
      else setQuery('')
      setActive(-1)
    } else {
      return
    }
    e.preventDefault()
  }

  return (
    <div className={`${styles.field} ${floating ? styles.floating : ''}`}>
      <label className="visually-hidden" htmlFor={`${id}-input`}>
        Search places
      </label>
      <input
        id={`${id}-input`}
        className={styles.input}
        type="search"
        role="combobox"
        placeholder="Search places"
        autoComplete="off"
        spellCheck={false}
        aria-autocomplete="list"
        aria-expanded={showPopup}
        aria-controls={listId}
        aria-activedescendant={showPopup && active >= 0 ? `${id}-opt-${active}` : undefined}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onFocus={() => setOpen(true)}
        // Delay so a click on a result lands before the list closes.
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
      />

      <div className={styles.popup} hidden={!showPopup}>
        {state.status === 'loading' && (
          <p className={styles.message} role="status">
            Searching…
          </p>
        )}
        {state.status === 'error' && (
          <div className={styles.message} role="alert">
            <p className={styles.error}>{state.message}</p>
            <button type="button" className={styles.retry} onMouseDown={(e) => e.preventDefault()} onClick={retry}>
              Try again
            </button>
          </div>
        )}
        {state.status === 'done' && results.length === 0 && (
          <p className={styles.message} role="status">
            No places match “{state.query}”.
          </p>
        )}
        <ul id={listId} role="listbox" aria-label="Places" className={styles.list}>
          {results.map((place, i) => (
            <li
              key={`${place.lat},${place.lon},${i}`}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              className={styles.option}
              // Keep focus in the input while choosing with the mouse.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(place)}
              onMouseEnter={() => setActive(i)}
            >
              <span className={styles.name}>{place.name}</span>
              <span className={styles.subtitle}>{placeSubtitle(place)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
