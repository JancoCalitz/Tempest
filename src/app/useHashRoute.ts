import { useCallback, useSyncExternalStore } from 'react'
import { parseHash, routeHref, type Route } from './routes'

// Hash routing keeps deep links and refreshes working on GitHub Pages,
// which cannot rewrite unknown paths to index.html.

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

function getSnapshot(): Route {
  return parseHash(window.location.hash)
}

export function useHashRoute(): [Route, (route: Route) => void] {
  const route = useSyncExternalStore(subscribe, getSnapshot)

  const navigate = useCallback((next: Route) => {
    window.location.hash = routeHref(next)
  }, [])

  return [route, navigate]
}
