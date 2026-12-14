import { describe, expect, it } from 'vitest'
import { current, decodeXml, gather, parseCap, parseFeed, parsePolygon, SAWS_FEED_URL, type SawsAlert } from './sawsWarnings.ts'

const NOW = new Date('2026-12-14T10:00:00+02:00')

const feed = (items: string) => `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0"><channel><title>Latest alerts from South Africa Weather Service</title><copyright>Public Domain</copyright>${items}</channel></rss>`

const item = (file: string, published: string) => `<item>
  <guid isPermaLink="true">http://www.weathersa.co.za/Documents/Warnings/${file}</guid>
  <link>http://www.weathersa.co.za/Documents/Warnings/${file}</link>
  <title> Severe Thunderstorms</title>
  <pubDate>${published}</pubDate></item>`

function cap(o: { id?: string; status?: string; msgType?: string; expires?: string; event?: string; polygon?: string } = {}) {
  return `<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
  <identifier>${o.id ?? 'abc2026.12.14.08.36.57'}</identifier>
  <sender>nfc@weathersa.co.za</sender>
  <sent>2026-12-14T08:36:57+02:00</sent>
  <status>${o.status ?? 'Actual'}</status>
  <msgType>${o.msgType ?? 'Update'}</msgType>
  <info>
    <language>en-EN</language>
    <event>${o.event ?? 'Severe Thunderstorms'}</event>
    <severity>Minor</severity><urgency>Future</urgency><certainty>Observed</certainty>
    <onset>2026-12-14T14:00:00+02:00</onset>
    <expires>${o.expires ?? '2026-12-14T21:59:59+02:00'}</expires>
    <headline>Severe Thunderstorms</headline>
    <description>Localised damages due to wind and hail &amp; flooding.</description>
    <instruction>Seek safe shelter from hail and lightning.</instruction>
    <parameter><valueName>alertType</valueName><value>Warning Level 2</value></parameter>
    <area><areaDesc>City of Tshwane</areaDesc><polygon>${o.polygon ?? '-25.5,28.0 -25.5,28.5 -26.0,28.5 -26.0,28.0 -25.5,28.0'}</polygon></area>
    <area><areaDesc>Broken</areaDesc><polygon>not,numbers</polygon></area>
  </info>
</alert>`
}

describe('parseFeed', () => {
  it('lists SAWS warning files over HTTPS, newest first', () => {
    const items = parseFeed(
      feed(item('A.xml', 'Sun, 13 Dec 2026 08:00:00 +0200') + item('B.xml', 'Mon, 14 Dec 2026 08:36:57 +0200')),
    )
    expect(items.map((i) => i.link)).toEqual([
      'https://www.weathersa.co.za/Documents/Warnings/B.xml',
      'https://www.weathersa.co.za/Documents/Warnings/A.xml',
    ])
  })

  it('ignores links to anywhere else', () => {
    const other = `<item><link>https://evil.example/Documents/Warnings/x.xml</link><pubDate>Mon, 14 Dec 2026 08:00:00 +0200</pubDate></item>`
    expect(parseFeed(feed(other))).toEqual([])
  })
})

describe('parsePolygon', () => {
  it('turns CAP lat,lon pairs into a closed lon,lat ring', () => {
    expect(parsePolygon('-25.5,28 -25.5,28.5 -26,28.5')).toEqual([
      [28, -25.5],
      [28.5, -25.5],
      [28.5, -26],
      [28, -25.5],
    ])
  })

  it('rejects malformed or out-of-range points', () => {
    expect(parsePolygon('a,b c,d e,f')).toBeNull()
    expect(parsePolygon('-95,28 -25,28 -26,29')).toBeNull()
    expect(parsePolygon('-25,28 -26,29')).toBeNull()
  })
})

describe('parseCap', () => {
  const link = 'https://www.weathersa.co.za/Documents/Warnings/B.xml'

  it('reads the warning as issued, keeping only valid areas', () => {
    const a = parseCap(cap(), link)!
    expect(a).toMatchObject({
      event: 'Severe Thunderstorms',
      headline: null,
      level: 'Warning Level 2',
      severity: 'Minor',
      msgType: 'Update',
      onset: '2026-12-14T12:00:00.000Z',
      expires: '2026-12-14T19:59:59.000Z',
      areas: ['City of Tshwane'],
      description: 'Localised damages due to wind and hail & flooding.',
    })
    expect(a.polygons).toHaveLength(1)
  })

  it('drops tests, cancellations and warnings without a usable area', () => {
    expect(parseCap(cap({ status: 'Test' }), link)).toBeNull()
    expect(parseCap(cap({ msgType: 'Cancel' }), link)).toBeNull()
    expect(parseCap(cap({ polygon: 'x' }), link)).toBeNull()
    expect(parseCap(cap({ expires: 'soon' }), link)).toBeNull()
  })

  it('decodes entities and CDATA', () => {
    expect(decodeXml('a &amp; b &#233; &#x41; <![CDATA[<c>]]>')).toBe('a & b é A <c>')
  })
})

describe('current', () => {
  it('keeps warnings that have not expired, newest first', () => {
    const base = parseCap(cap(), 'x')!
    const alerts: SawsAlert[] = [
      { ...base, id: 'old', expires: '2026-12-13T10:00:00Z' },
      { ...base, id: 'a', sent: '2026-12-14T05:00:00Z' },
      { ...base, id: 'b', sent: '2026-12-14T06:00:00Z' },
    ]
    expect(current(alerts, NOW).map((a) => a.id)).toEqual(['b', 'a'])
  })
})

describe('gather', () => {
  const ok = (text: string) => ({ ok: true, status: 200, text: async () => text })

  it('reads recent warning files and writes the ones in force', async () => {
    const files: Record<string, string> = {
      [SAWS_FEED_URL]: feed(item('B.xml', 'Mon, 14 Dec 2026 08:36:57 +0200') + item('Old.xml', 'Mon, 01 Dec 2025 08:00:00 +0200')),
      'https://www.weathersa.co.za/Documents/Warnings/B.xml': cap(),
    }
    const requested: string[] = []
    const out = await gather(async (url) => {
      requested.push(url)
      return ok(files[url])
    }, NOW)
    expect(out.status).toBe('ok')
    expect(out.alerts).toHaveLength(1)
    expect(out.retrievedAt).toBe(NOW.toISOString())
    // Files older than the look-back window are not fetched.
    expect(requested).toHaveLength(2)
  })

  it('records a failure instead of publishing a partial list as complete', async () => {
    const out = await gather(async (url) => (url === SAWS_FEED_URL ? ok(feed(item('B.xml', 'Mon, 14 Dec 2026 08:36:57 +0200'))) : { ok: false, status: 500, text: async () => '' }), NOW)
    expect(out).toMatchObject({ status: 'error', alerts: [] })
    expect(out.message).toMatch(/1 of 1 SAWS warning files could not be read/)
  })

  it('records an unreachable feed', async () => {
    const out = await gather(async () => {
      throw new Error('getaddrinfo ENOTFOUND')
    }, NOW)
    expect(out).toMatchObject({ status: 'error', message: 'getaddrinfo ENOTFOUND' })
  })
})
