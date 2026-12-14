import { useSyncExternalStore } from 'react'

export type Layout = 'mobile' | 'tablet' | 'desktop'

// Layout follows the viewport (not the user agent). Keep in sync with the
// breakpoints used in AppShell.module.css.
const TABLET = '(min-width: 40rem)'
const DESKTOP = '(min-width: 64rem)'

function query(q: string): boolean {
  return typeof window.matchMedia === 'function' ? window.matchMedia(q).matches : false
}

function subscribe(onChange: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {}
  const lists = [TABLET, DESKTOP].map((q) => window.matchMedia(q))
  lists.forEach((l) => l.addEventListener('change', onChange))
  return () => lists.forEach((l) => l.removeEventListener('change', onChange))
}

function getSnapshot(): Layout {
  // Without matchMedia (e.g. tests) assume desktop.
  if (typeof window.matchMedia !== 'function') return 'desktop'
  if (query(DESKTOP)) return 'desktop'
  if (query(TABLET)) return 'tablet'
  return 'mobile'
}

export function useLayout(): Layout {
  return useSyncExternalStore(subscribe, getSnapshot)
}
