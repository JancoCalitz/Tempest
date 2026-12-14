import { useSavedPlaces } from '../../app/savedPlacesContext'
import { MAX_SAVED_PLACES } from '../../app/savedPlacesStorage'
import { Button } from '../../components/Button'
import type { Place } from '../../types/weather'

/** Save or unsave a place. aria-pressed tells assistive tech which state it is in. */
export function SaveToggle({ place }: { place: Place }) {
  const { isSaved, save, remove, full } = useSavedPlaces()
  const saved = isSaved(place)
  const blocked = !saved && full
  return (
    <Button
      size="sm"
      variant={saved ? 'secondary' : 'quiet'}
      aria-pressed={saved}
      disabled={blocked}
      title={blocked ? `You can save up to ${MAX_SAVED_PLACES} places. Remove one first.` : undefined}
      onClick={() => (saved ? remove(place) : save(place))}
    >
      {saved ? 'Saved' : 'Save place'}
    </Button>
  )
}
