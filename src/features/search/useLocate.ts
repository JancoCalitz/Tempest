import { useCallback, useState } from 'react'
import type { Place } from '../../types/weather'

export type LocateState = { status: 'idle' } | { status: 'locating' } | { status: 'error'; message: string }

const MESSAGES: Record<number, string> = {
  1: 'Location access is blocked for this site. Allow it in your browser’s settings, or search instead.',
  2: 'Your device could not find its location. Try again, or search instead.',
  3: 'Finding your location took too long. Try again, or search instead.',
}

/**
 * The device's position, asked for only when the user presses the button. It is
 * rounded to about 1 km: finer than the forecast grids, coarser than an address.
 */
export function useLocate(onFound: (place: Place) => void) {
  const [state, setState] = useState<LocateState>({ status: 'idle' })
  const locate = useCallback(() => {
    if (!navigator.geolocation) {
      setState({ status: 'error', message: 'This browser cannot share its location. Search instead.' })
      return
    }
    setState({ status: 'locating' })
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setState({ status: 'idle' })
        onFound({
          lat: Math.round(coords.latitude * 100) / 100,
          lon: Math.round(coords.longitude * 100) / 100,
          name: 'My location',
          origin: 'device',
        })
      },
      (err) => setState({ status: 'error', message: MESSAGES[err.code] ?? MESSAGES[2] }),
      { timeout: 15_000, maximumAge: 300_000 },
    )
  }, [onFound])
  return { state, locate }
}
