/**
 * How the service worker treats a request. Kept free of imports and outer
 * variables: the build inlines this function's source into sw.js.
 *
 * - network-first: the app page. Always fetched fresh when online; the cached
 *   copy is only an offline fallback.
 * - cache-first: same-origin files whose URL changes when their content does
 *   (hashed build assets, the version-pinned Cesium folder, icons).
 * - none: everything else, above all weather, warning and imagery requests to
 *   other origins. Those are never cached, so stale data is never shown as current.
 */
export type SwStrategy = 'network-first' | 'cache-first' | 'none'

export function swStrategy(request: { url: string; method: string; mode: string }, scope: string): SwStrategy {
  if (request.method !== 'GET') return 'none'
  const url = new URL(request.url)
  const root = new URL(scope)
  if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return 'none'
  const path = url.pathname.slice(root.pathname.length)
  if (request.mode === 'navigate') return path === '' || path === 'index.html' ? 'network-first' : 'none'
  if (url.search) return 'none'
  if (/^(assets|cesium|icons)\//.test(path)) return 'cache-first'
  if (path === 'favicon.svg' || path === 'manifest.webmanifest') return 'cache-first'
  return 'none'
}
