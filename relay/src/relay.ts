/**
 * Tempest SAWS relay: reads the South African Weather Service warnings feed
 * when the app asks, and answers with the same JSON as the copy published with
 * the site (build/sawsWarnings.ts). SAWS sends no CORS header, so the browser
 * cannot read the feed itself.
 *
 * - The answer is kept in Cloudflare's edge cache for two minutes, so SAWS is
 *   asked at most about once every two minutes per data centre.
 * - Warning files never change once published, so parsed files are kept in
 *   Workers KV and only new ones are fetched. That keeps each request well
 *   under the free plan's 50 subrequests.
 * - Nothing about the visitor is stored or logged; the app never sends its
 *   location (it matches warning areas in the browser).
 */
import { gatherFiles, type SawsAlert } from '../../build/sawsWarnings.ts'

export interface KvStore {
  get(key: string): Promise<string | null>
  put(key: string, value: string): Promise<void>
}

export interface EdgeCache {
  match(request: Request): Promise<Response | undefined>
  put(request: Request, response: Response): Promise<void>
}

export interface Env {
  SAWS: KvStore
}

export interface Deps {
  fetch: (url: string, init?: RequestInit) => Promise<Response>
  cache?: EdgeCache
  now?: () => Date
  waitUntil?: (work: Promise<unknown>) => void
}

/** Sites allowed to read the relay from a browser. */
export const ALLOWED_ORIGINS = ['https://jancocalitz.github.io', 'http://localhost:5173', 'http://localhost:4173']
export const PATH = '/saws-warnings.json'
export const FILES_KEY = 'saws-files-v1'
/** Seconds an answer is reused: a finished read, and one worth retrying soon (so a SAWS outage is not hammered). */
export const FRESH_SECONDS = 120
export const RETRY_SECONDS = 30
/** New warning files read per request; a backlog is finished over the next requests. */
export const MAX_FETCHES = 40
const CACHE_KEY = 'https://tempest-saws-relay.internal/saws-warnings.json'

function corsHeaders(origin: string | null): Record<string, string> {
  return origin && ALLOWED_ORIGINS.includes(origin)
    ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
    : { Vary: 'Origin' }
}

function withCors(response: Response, origin: string | null): Response {
  const out = new Response(response.body, response)
  for (const [k, v] of Object.entries(corsHeaders(origin))) out.headers.set(k, v)
  return out
}

async function loadFiles(kv: KvStore): Promise<Map<string, SawsAlert | null>> {
  try {
    const raw = await kv.get(FILES_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    return parsed && typeof parsed === 'object' ? new Map(Object.entries(parsed as Record<string, SawsAlert | null>)) : new Map()
  } catch {
    // An unreadable store only costs refetching the files.
    return new Map()
  }
}

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  const origin = request.headers.get('Origin')
  const url = new URL(request.url)
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: { ...corsHeaders(origin), 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' },
    })
  }
  if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, OPTIONS' } })
  if (url.pathname !== PATH) return new Response('Not found', { status: 404 })

  const key = new Request(CACHE_KEY)
  const hit = await deps.cache?.match(key)
  if (hit) return withCors(hit, origin)

  const now = deps.now?.() ?? new Date()
  const known = await loadFiles(env.SAWS)
  const fetchText = (link: string) =>
    deps.fetch(link, { headers: { 'User-Agent': 'Tempest weather app (SAWS relay)' }, signal: AbortSignal.timeout(20_000) })
  const { file, files, changed } = await gatherFiles(fetchText, now, { known, maxFetches: MAX_FETCHES })
  if (changed) {
    try {
      await env.SAWS.put(FILES_KEY, JSON.stringify(Object.fromEntries(files)))
    } catch {
      // Not fatal: the files are fetched again next time.
    }
  }

  // Files SAWS says do not exist are not worth an early retry; other failures are.
  const retrySoon = file.status === 'error' || file.missing?.some((m) => m.reason === 'unread')
  const seconds = retrySoon ? RETRY_SECONDS : FRESH_SECONDS
  const response = new Response(JSON.stringify(file), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      // Browsers may reuse it for a minute; the edge cache holds it for `seconds`.
      'Cache-Control': `public, max-age=${Math.min(60, seconds)}, s-maxage=${seconds}`,
    },
  })
  if (deps.cache) {
    const store = deps.cache.put(key, response.clone()).catch(() => undefined)
    if (deps.waitUntil) deps.waitUntil(store)
    else await store
  }
  return withCors(response, origin)
}
