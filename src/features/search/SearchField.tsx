import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useSavedPlaces } from '../../app/savedPlacesContext'
import { useSelection } from '../../app/selectionContext'
import type { Place } from '../../types/weather'
import { formatLatLon } from '../../utils/geo'
import { placeLabel, placeSubtitle } from './place'
import { useLocate } from './useLocate'
import { usePlaceSearch } from './usePlaceSearch'
import styles from './SearchField.module.css'

type Option = { kind: 'locate' } | { kind: 'saved' | 'result'; place: Place }

interface SearchFieldProps {
  /** Floating variant sits over the globe on mobile. */
  floating?: boolean
  /** Called after a place is chosen (e.g. to switch to a section that shows it). */
  onChosen?: (place: Place) => void
}

/**
 * Location search as an ARIA 1.2 combobox: type to search, arrow keys to
 * move, Enter to choose, Escape to close. Before anything is typed it offers
 * the device's location and the saved places.
 */
export function SearchField({ floating = false, onChosen }: SearchFieldProps) {
  const { selected, select } = useSelection()
  const { places: saved } = useSavedPlaces()
  const [query, setQuery] = useState(selected?.name ?? '')
  // The field follows the selected place, wherever it was chosen.
  const [shown, setShown] = useState(selected)
  if (shown !== selected) {
    setShown(selected)
    setQuery(selected?.name ?? '')
  }
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  // Nothing typed since the last choice: offer shortcuts instead of searching.
  const browsing = query.trim() === '' || query === selected?.name
  const { state, retry } = usePlaceSearch(browsing ? '' : query, selected)
  const id = useId()
  const listId = `${id}-list`

  const choose = useCallback((place: Place) => {
    select(place)
    setQuery(place.name ?? '')
    setOpen(false)
    setActive(-1)
    onChosen?.(place)
  }, [select, onChosen])
  const { state: located, locate } = useLocate(choose)

  const results = state.status === 'done' ? state.results.places : []
  const options: Option[] = browsing
    ? [{ kind: 'locate' }, ...saved.map((place): Option => ({ kind: 'saved', place }))]
    : results.map((place): Option => ({ kind: 'result', place }))
  const showPopup = open && (browsing || state.status !== 'idle')
  const pick = (o: Option) => (o.kind === 'locate' ? locate() : choose(o.place))

  // Keep the option reached with the arrow keys in view.
  const listRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (active >= 0) listRef.current?.children[active]?.scrollIntoView?.({ block: 'nearest' })
  }, [active])

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && options.length) {
      setOpen(true)
      setActive((i) => (i + 1) % options.length)
    } else if (e.key === 'ArrowUp' && options.length) {
      setOpen(true)
      setActive((i) => (i <= 0 ? options.length - 1 : i - 1))
    } else if (e.key === 'Enter' && showPopup && options.length) {
      // Shortcuts need a deliberate move to them; the top search result does not.
      if (active >= 0 || !browsing) pick(options[Math.max(active, 0)])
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
        placeholder="Town, suburb or address"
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
        onFocus={(e) => {
          setOpen(true)
          e.target.select()
        }}
        // Delay so a click on a result lands before the list closes.
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
      />

      <div className={styles.popup} hidden={!showPopup}>
        {browsing && located.status !== 'idle' && (
          <p className={styles.message} role={located.status === 'error' ? 'alert' : 'status'}>
            {located.status === 'error' ? located.message : 'Finding your location…'}
          </p>
        )}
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
        {state.status === 'done' && state.results.note && (
          <p className={styles.message} role="status">
            {state.results.note}
          </p>
        )}
        <ul ref={listRef} id={listId} role="listbox" aria-label="Places" className={styles.list}>
          {options.map((o, i) => (
            <li
              key={o.kind === 'locate' ? 'locate' : `${o.place.lat},${o.place.lon},${i}`}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              className={styles.option}
              // Keep focus in the input while choosing with the mouse.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(o)}
              onMouseEnter={() => setActive(i)}
            >
              {o.kind === 'locate' ? (
                <>
                  <span className={styles.name}>Use my location</span>
                  <span className={styles.subtitle}>Your browser asks first; rounded to about 1 km</span>
                </>
              ) : (
                <>
                  <span className={styles.name}>{placeLabel(o.place)}</span>
                  <span className={styles.subtitle}>
                    {o.kind === 'saved' && 'Saved · '}
                    {placeSubtitle(o.place) || formatLatLon(o.place)}
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
        {state.status === 'done' && state.results.pending && (
          <p className={styles.credit} role="status">
            Looking for streets and suburbs…
          </p>
        )}
        {state.status === 'done' && state.results.osm && (
          <p className={styles.credit}>Streets and suburbs © OpenStreetMap contributors</p>
        )}
      </div>
    </div>
  )
}
