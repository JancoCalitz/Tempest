import { useState } from 'react'
import { placeHash } from '../../app/placeLink'
import { useHashRoute } from '../../app/useHashRoute'
import { Button } from '../../components/Button'
import type { Place } from '../../types/weather'
import { placeLabel } from '../search/place'
import styles from './ShareLink.module.css'

/** A link that opens this section at this place: the phone's share sheet, or the clipboard. */
export function ShareLink({ place }: { place: Place }) {
  const [route] = useHashRoute()
  const [result, setResult] = useState<'copied' | 'failed' | null>(null)
  const url = `${window.location.origin}${window.location.pathname}${placeHash(route, place)}`

  const share = async () => {
    setResult(null)
    const touch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
    if (touch && navigator.share) {
      try {
        await navigator.share({ title: `${placeLabel(place)} · Tempest`, url })
        return
      } catch (err) {
        // Closing the share sheet is not a failure.
        if (err instanceof DOMException && err.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setResult('copied')
    } catch {
      setResult('failed')
    }
  }

  return (
    <span className={styles.share}>
      <Button size="sm" variant="quiet" onClick={() => void share()}>
        Share link
      </Button>
      <span role="status" className={styles.status}>
        {result === 'copied' && 'Link copied'}
        {result === 'failed' && 'Copy this link:'}
      </span>
      {result === 'failed' && (
        <input className={styles.url} readOnly value={url} aria-label="Link to this place" onFocus={(e) => e.target.select()} />
      )}
    </span>
  )
}
