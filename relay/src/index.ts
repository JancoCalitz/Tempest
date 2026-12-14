// Cloudflare Worker entry for the SAWS relay. See relay.ts.
import { handle, type EdgeCache, type Env } from './relay.ts'

export default {
  fetch(request: Request, env: Env, ctx: { waitUntil(work: Promise<unknown>): void }): Promise<Response> {
    const cache = (globalThis as unknown as { caches?: { default: EdgeCache } }).caches?.default
    return handle(request, env, {
      fetch: (url, init) => fetch(url, init),
      cache,
      waitUntil: (work) => ctx.waitUntil(work),
    })
  },
}
