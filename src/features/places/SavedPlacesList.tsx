import { useSavedPlaces } from '../../app/savedPlacesContext'
import { MAX_SAVED_PLACES, placeKey } from '../../app/savedPlacesStorage'
import { useSelection } from '../../app/selectionContext'
import { Button } from '../../components/Button'
import { CloseIcon } from '../../components/icons'
import { placeLabel, placeSubtitle } from '../search/place'
import styles from './SavedPlacesList.module.css'

export function SavedPlacesList() {
  const { places, remove, full } = useSavedPlaces()
  const { selected, select } = useSelection()
  const current = selected ? placeKey(selected) : null

  if (places.length === 0) {
    return (
      <p className="muted">
        Nothing saved yet. Use “Save place” on a selected location. Saved places stay in this browser
        only and are not synced between devices.
      </p>
    )
  }

  return (
    <>
      <ul className={styles.list}>
        {places.map((p) => {
          const key = placeKey(p)
          const label = placeLabel(p)
          return (
            <li key={key} className={styles.item}>
              <button
                type="button"
                className={styles.place}
                aria-current={key === current ? 'true' : undefined}
                onClick={() => select(p)}
              >
                <span className={styles.name}>{label}</span>
                {placeSubtitle(p) && <span className={styles.sub}>{placeSubtitle(p)}</span>}
              </button>
              <Button size="sm" variant="quiet" icon aria-label={`Remove ${label} from saved places`} onClick={() => remove(p)}>
                <CloseIcon />
              </Button>
            </li>
          )
        })}
      </ul>
      <p className={styles.note}>
        {places.length} of {MAX_SAVED_PLACES}
        {full ? ' · list full, remove one to save another' : ''} · kept in this browser only
      </p>
    </>
  )
}
