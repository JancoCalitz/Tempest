import { describeWeather } from '../utils/weatherCodes'

// Small line icons for forecast grids: one per kind of sky, drawn on a 20×20
// grid with a 1.5 stroke like the navigation icons. Each carries its WMO
// description as its accessible name, so the picture is never the only clue.

type Sky = 'clear' | 'partly' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'thunder'

function skyKind(code: number): Sky | null {
  if (code <= 1) return 'clear'
  if (code === 2) return 'partly'
  if (code === 3) return 'cloudy'
  if (code === 45 || code === 48) return 'fog'
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code >= 95 && code <= 99) return 'thunder'
  return null
}

const SUN = (
  <>
    <circle cx="10" cy="10" r="3.4" />
    <path d="M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M4.7 15.3 6 14M14 6l1.3-1.3" />
  </>
)
const MOON = <path d="M14.8 12.6A5.8 5.8 0 0 1 7.4 5.2a5.8 5.8 0 1 0 7.4 7.4z" />
const CLOUD = <path d="M5.8 15.5h8.6a3.1 3.1 0 0 0 0-6.2 4.4 4.4 0 0 0-8.4 1.2 2.5 2.5 0 0 0-.2 5z" />
const SMALL_CLOUD = <path d="M7 16.5h7.2a2.6 2.6 0 0 0 0-5.2 3.7 3.7 0 0 0-7 1 2.1 2.1 0 0 0-.2 4.2z" />

/** The sky for one hour; null code shows nothing (the caller shows "no data"). */
export function SkyIcon({ code, day, size = 20 }: { code: number | null; day: boolean; size?: number }) {
  if (code === null) return null
  const kind = skyKind(code)
  if (!kind) return null
  const label = describeWeather(code)
  return (
    <svg
      className="sky-icon"
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label={label}
      focusable="false"
    >
      <title>{label}</title>
      {kind === 'clear' && (day ? SUN : MOON)}
      {kind === 'partly' && (
        <>
          <g transform="translate(-3 -3) scale(0.8)">{day ? SUN : MOON}</g>
          {SMALL_CLOUD}
        </>
      )}
      {kind === 'cloudy' && CLOUD}
      {kind === 'fog' && <path d="M3.5 8h13M5 11h10M3.5 14h13" />}
      {kind === 'rain' && (
        <>
          <g transform="translate(0 -3)">{CLOUD}</g>
          <path d="M7 15.5l-1 2M10.5 15.5l-1 2M14 15.5l-1 2" />
        </>
      )}
      {kind === 'snow' && (
        <>
          <g transform="translate(0 -3)">{CLOUD}</g>
          <path d="M7 16.5h.01M10.5 17.5h.01M14 16.5h.01" strokeWidth="2" />
        </>
      )}
      {kind === 'thunder' && (
        <>
          <g transform="translate(0 -3)">{CLOUD}</g>
          <path d="M10.5 13.5 8.8 16.5h2.6l-1.6 3" />
        </>
      )}
    </svg>
  )
}

/**
 * An arrow pointing the way wind or waves are heading, given the direction
 * they come from (meteorological degrees). Decorative: the cell's text names
 * the direction for assistive technology.
 */
export function DirectionArrow({ from, size = 11 }: { from: number; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 12"
      aria-hidden="true"
      focusable="false"
      style={{ transform: `rotate(${(from + 180) % 360}deg)`, flex: 'none' }}
    >
      <path d="M6 1l3.6 9.2L6 8.1 2.4 10.2z" fill="currentColor" />
    </svg>
  )
}
