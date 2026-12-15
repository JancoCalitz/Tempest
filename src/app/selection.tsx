import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Place } from '../types/weather'
import { loadLastPlace, saveLastPlace } from './lastPlaceStorage'
import { placeFromHash } from './placeLink'
import { parseHash, routeHref } from './routes'
import { SelectionContext, type SelectionValue } from './selectionContext'

export function SelectionProvider({ children }: { children: ReactNode }) {
  // A shared link wins over the place from the last visit.
  const [selected, setSelected] = useState<Place | null>(() => placeFromHash(window.location.hash) ?? loadLastPlace())

  useEffect(() => {
    const openLink = () => {
      const { hash } = window.location
      const place = placeFromHash(hash)
      if (!place) return
      setSelected(place)
      saveLastPlace(place)
      // Used once: otherwise a refresh would undo a later choice.
      window.history.replaceState(null, '', routeHref(parseHash(hash)))
    }
    openLink()
    window.addEventListener('hashchange', openLink)
    return () => window.removeEventListener('hashchange', openLink)
  }, [])

  const value = useMemo<SelectionValue>(() => {
    const choose = (place: Place | null) => {
      setSelected(place)
      saveLastPlace(place)
    }
    return { selected, select: choose, clear: () => choose(null) }
  }, [selected])
  return <SelectionContext value={value}>{children}</SelectionContext>
}
