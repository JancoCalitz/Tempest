export const ROUTES = ['explore', 'radar', 'forecasts', 'fishing', 'lab', 'insights'] as const

export type Route = (typeof ROUTES)[number]

export const DEFAULT_ROUTE: Route = 'explore'

export const ROUTE_LABELS: Record<Route, string> = {
  explore: 'Explore',
  radar: 'Radar',
  forecasts: 'Forecasts',
  fishing: 'Fishing',
  lab: 'Lab',
  insights: 'Insights',
}

export function isRoute(value: string): value is Route {
  return (ROUTES as readonly string[]).includes(value)
}

/** Parses `#/radar`, `#radar`, `#/radar/anything` → `radar`; anything unknown → default. */
export function parseHash(hash: string): Route {
  const segment = hash.replace(/^#\/?/, '').split(/[/?]/)[0].toLowerCase()
  return isRoute(segment) ? segment : DEFAULT_ROUTE
}

export function routeHref(route: Route): string {
  return `#/${route}`
}
