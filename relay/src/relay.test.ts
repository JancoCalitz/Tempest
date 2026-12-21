// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { SAWS_FEED_URL } from '../../build/sawsWarnings.ts'
import { FILES_KEY, PATH, handle, type EdgeCache, type KvStore } from './relay.ts'

const NOW = new Date('2026-12-14T10:00:00Z')
const PUB = 'Mon, 14 Dec 2026 08:36:57 +0200'
const link = (f: string) => `https://www.weathersa.co.za/Documents/Warnings/${f}`

const feed = (names: string[]) =>
  `<?xml version="1.0"?><rss><channel>${names
    .map((n) => `<item><title>x</title><link>http://www.weathersa.co.za/Documents/Warnings/${n}</link><pubDate>${PUB}</pubDate></item>`)
    .join('')}</channel></rss>`

const cap = (id: string) => `<alert><identifier>${id}</identifier><sent>2026-12-14T08:36:57+02:00</sent><status>Actual</status>
<msgType>Alert</msgType><info><event>Damaging Waves</event><severity>Minor</severity><urgency>Future</urgency><certainty>Likely</certainty>
<onset>2026-12-14T14:00:00+02:00</onset><expires>2026-12-15T21:59:59+02:00</expires>
<parameter><valueName>alertType</valueName><value>Warning Level 4</value></parameter>
<area><areaDesc>M_Table Bay / Table Bay</areaDesc><polygon>-33.8,18.3 -33.8,18.5 -34.0,18.5 -34.0,18.3 -33.8,18.3</polygon></area></info></alert>`

function saws(names: string[], fail = false) {
  const requested: string[] = []
  const fetch = async (url: string) => {
    requested.push(url)
    if (fail) throw new Error('getaddrinfo ENOTFOUND')
    return new Response(url === SAWS_FEED_URL ? feed(names) : cap(url))
  }
  return { requested, fetch }
}

function memoryKv(): KvStore & { data: Map<string, string>; puts: number } {
  const data = new Map<string, string>()
  const kv = {
    data,
    puts: 0,
    get: async (k: string) => data.get(k) ?? null,
    put: async (k: string, v: string) => {
      kv.puts++
      data.set(k, v)
    },
  }
  return kv
}

function memoryCache(): EdgeCache & { size: () => number } {
  const store = new Map<string, Response>()
  return {
    size: () => store.size,
    match: async (r) => store.get(r.url)?.clone(),
    put: async (r, res) => void store.set(r.url, res),
  }
}

type Body = { version: number; status: string; retrievedAt: string; alerts: { event: string }[] }
const json = async (r: Response) => (await r.json()) as Body

const get = (origin = 'https://jancocalitz.github.io', path = PATH) =>
  new Request(`https://tempest-saws-relay.example.workers.dev${path}`, { headers: { Origin: origin } })

describe('SAWS relay', () => {
  it('answers with the same JSON as the published copy, readable by Tempest', async () => {
    const s = saws(['A.xml'])
    const res = await handle(get(), { SAWS: memoryKv() }, { fetch: s.fetch, now: () => NOW })
    expect(res.status).toBe(200)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://jancocalitz.github.io')
    const body = await json(res)
    expect(body).toMatchObject({ version: 1, status: 'ok', retrievedAt: NOW.toISOString() })
    expect(body.alerts).toHaveLength(1)
    expect(body.alerts[0].event).toBe('Damaging Waves')
  })

  it('grants CORS only to Tempest’s own origins', async () => {
    const res = await handle(get('https://example.com'), { SAWS: memoryKv() }, { fetch: saws(['A.xml']).fetch, now: () => NOW })
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull()
    const pre = await handle(
      new Request(`https://x.workers.dev${PATH}`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173' } }),
      { SAWS: memoryKv() },
      { fetch: saws([]).fetch },
    )
    expect(pre.status).toBe(204)
    expect(pre.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173')
  })

  it('keeps parsed files, so later requests fetch only the feed and new files', async () => {
    const kv = memoryKv()
    await handle(get(), { SAWS: kv }, { fetch: saws(['A.xml', 'B.xml']).fetch, now: () => NOW })
    expect(JSON.parse(kv.data.get(FILES_KEY)!)).toHaveProperty([link('A.xml')])

    const second = saws(['A.xml', 'B.xml', 'C.xml'])
    const res = await handle(get(), { SAWS: kv }, { fetch: second.fetch, now: () => NOW })
    expect(second.requested).toEqual([SAWS_FEED_URL, link('C.xml')])
    expect((await json(res)).alerts).toHaveLength(3)

    // Nothing new: no KV write (the free plan allows 1,000 a day).
    const puts = kv.puts
    await handle(get(), { SAWS: kv }, { fetch: saws(['A.xml', 'B.xml', 'C.xml']).fetch, now: () => NOW })
    expect(kv.puts).toBe(puts)
  })

  it('serves from the edge cache within two minutes, without asking SAWS', async () => {
    const cache = memoryCache()
    const kv = memoryKv()
    await handle(get(), { SAWS: kv }, { fetch: saws(['A.xml']).fetch, now: () => NOW, cache })
    const again = saws(['A.xml'])
    const res = await handle(get('http://localhost:4173'), { SAWS: kv }, { fetch: again.fetch, now: () => NOW, cache })
    expect(again.requested).toEqual([])
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:4173')
    expect(res.headers.get('Cache-Control')).toMatch(/s-maxage=120/)
  })

  it('reports a SAWS failure as an error file, cached only briefly', async () => {
    const res = await handle(get(), { SAWS: memoryKv() }, { fetch: saws([], true).fetch, now: () => NOW })
    const body = await json(res)
    expect(body).toMatchObject({ status: 'error', alerts: [] })
    expect(res.headers.get('Cache-Control')).toMatch(/s-maxage=30/)
  })

  it('answers with what it can read, and tries the missing files again', async () => {
    const kv = memoryKv()
    const names = ['A.xml', 'GP_B.xml']
    const broken = (status: number) => async (url: string) =>
      url === link('GP_B.xml') ? new Response('', { status }) : new Response(url === SAWS_FEED_URL ? feed(names) : cap(url))
    const gone = await handle(get(), { SAWS: kv }, { fetch: broken(404), now: () => NOW })
    expect(await json(gone)).toMatchObject({ status: 'partial', alerts: [{}], missing: [{ region: 'Gauteng', reason: 'gone' }] })
    expect(gone.headers.get('Cache-Control')).toMatch(/s-maxage=120/)
    const failed = await handle(get(), { SAWS: kv }, { fetch: broken(503), now: () => NOW })
    expect(failed.headers.get('Cache-Control')).toMatch(/s-maxage=30/)
    // Only the first request read anything new.
    expect(kv.puts).toBe(1)

    const back = saws(names)
    const res = await handle(get(), { SAWS: kv }, { fetch: back.fetch, now: () => NOW })
    expect(back.requested).toEqual([SAWS_FEED_URL, link('GP_B.xml')])
    expect(await json(res)).toMatchObject({ status: 'ok', alerts: [{}, {}] })
  })

  it('still works when the stored files are unreadable', async () => {
    const kv = memoryKv()
    kv.data.set(FILES_KEY, '{broken')
    const res = await handle(get(), { SAWS: kv }, { fetch: saws(['A.xml']).fetch, now: () => NOW })
    expect((await json(res)).status).toBe('ok')
  })

  it('answers other paths and methods plainly', async () => {
    expect((await handle(get(undefined, '/'), { SAWS: memoryKv() }, { fetch: saws([]).fetch })).status).toBe(404)
    const post = new Request(`https://x.workers.dev${PATH}`, { method: 'POST' })
    expect((await handle(post, { SAWS: memoryKv() }, { fetch: saws([]).fetch })).status).toBe(405)
  })
})
