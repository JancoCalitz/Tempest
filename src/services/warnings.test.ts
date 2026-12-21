import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchSawsCopy,
  SAWS_MAX_AGE_MS,
  candidateSources,
  clearWarningsCache,
  containsPoint,
  dwdAlertsUrl,
  fetchWarnings,
  parseDwd,
  parseEccc,
  parseNws,
  parseSawsCopy,
  sawsAlertsAt,
  SAWS_RELAY_URL,
} from './warnings'

const square = (w: number, s: number, e: number, n: number) => [
  [w, s],
  [e, s],
  [e, n],
  [w, n],
  [w, s],
]

const nwsBody = {
  features: [
    {
      properties: {
        id: 'urn:nws:1',
        event: 'Flood Advisory',
        headline: 'Flood Advisory until 5:15PM EST',
        severity: 'Minor',
        certainty: 'Likely',
        urgency: 'Expected',
        sent: '2026-12-14T05:15:00-05:00',
        effective: '2026-12-14T05:15:00-05:00',
        onset: null,
        expires: '2026-12-14T17:15:00-05:00',
        ends: null,
        areaDesc: 'Henderson, NC',
        description: '* WHAT...Minor flooding.',
        instruction: "Turn around, don't drown.",
      },
    },
    { properties: { event: null } },
  ],
}

const ecccFeature = (status: string, geometry: unknown) => ({
  id: 'abc_fea1-1',
  geometry,
  properties: {
    alert_name_en: 'special weather statement',
    alert_type: 'statement',
    risk_colour_en: 'yellow',
    status_en: status,
    publication_datetime: '2026-12-14T08:58:12.129Z',
    expiration_datetime: '2026-12-15T00:58:12.129Z',
    event_end_datetime: '2026-12-16T09:00:00.000Z',
    feature_name_en: 'Halifax Metro',
    alert_text_en: 'Wet and windy conditions.',
  },
})

const dwdFeature = (id: string, extra: Record<string, unknown> = {}) => ({
  properties: {
    IDENTIFIER: id,
    STATUS: 'Actual',
    MSGTYPE: 'Alert',
    EVENT: 'FROST',
    HEADLINE: 'Amtliche WARNUNG vor FROST',
    SEVERITY: 'Minor',
    CERTAINTY: 'Likely',
    URGENCY: 'Immediate',
    SENT: '2026-12-14T10:20:00Z',
    ONSET: '2026-12-14T11:00:00Z',
    EXPIRES: '2026-12-15T02:00:00Z',
    AREADESC: 'Jarmen',
    WEB: 'https://dwd.de/warnungen',
    ...extra,
  },
})

describe('coverage', () => {
  it('chooses services by country code when geocoding supplied one', () => {
    expect(candidateSources({ lat: 0, lon: 0, countryCode: 'us' })).toEqual(['nws'])
    expect(candidateSources({ lat: 0, lon: 0, countryCode: 'CA' })).toEqual(['eccc'])
    expect(candidateSources({ lat: 0, lon: 0, countryCode: 'DE' })).toEqual(['dwd'])
    expect(candidateSources({ lat: -33.9, lon: 18.4, countryCode: 'ZA' })).toEqual(['saws'])
    expect(candidateSources({ lat: 0, lon: 0, countryCode: 'FR' })).toEqual([])
  })

  it('falls back to rough extents for points picked on the globe', () => {
    expect(candidateSources({ lat: 18.4, lon: -66.1 })).toEqual(['nws'])
    // Toronto lies inside both boxes; each service then answers for itself.
    expect(candidateSources({ lat: 43.65, lon: -79.38 })).toEqual(['nws', 'eccc'])
    expect(candidateSources({ lat: 52.5, lon: 13.4 })).toEqual(['dwd'])
    expect(candidateSources({ lat: 48.85, lon: 2.35 })).toEqual([])
  })

  it('tests points against polygons, holes included', () => {
    const donut = { type: 'Polygon', coordinates: [square(0, 0, 10, 10), square(4, 4, 6, 6)] }
    expect(containsPoint(donut, 2, 2)).toBe(true)
    expect(containsPoint(donut, 5, 5)).toBe(false)
    expect(containsPoint({ type: 'MultiPolygon', coordinates: [[square(20, 20, 21, 21)], [square(0, 0, 1, 1)]] }, 0.5, 0.5)).toBe(
      true,
    )
    expect(containsPoint({ type: 'Point', coordinates: [0, 0] }, 0, 0)).toBe(false)
  })
})

describe('parsers', () => {
  it('keeps NWS wording and labels expiry when no end time is given', () => {
    const [a, ...rest] = parseNws(nwsBody, 35.3, -82.4)
    expect(rest).toHaveLength(0)
    expect(a.event).toBe('Flood Advisory')
    expect(a.terms).toEqual([
      { label: 'Severity', value: 'Minor' },
      { label: 'Certainty', value: 'Likely' },
      { label: 'Urgency', value: 'Expected' },
    ])
    expect(a.onset?.toISOString()).toBe('2026-12-14T10:15:00.000Z')
    expect(a.untilLabel).toBe('Expires')
    expect(a.link).toBe('https://forecast.weather.gov/MapClick.php?lat=35.3000&lon=-82.4000')
  })

  it('keeps only active Canadian alerts whose zone contains the point', () => {
    const zone = { type: 'Polygon', coordinates: [square(-64, 44, -63, 45)] }
    const elsewhere = { type: 'Polygon', coordinates: [square(-60, 44, -59, 45)] }
    const alerts = parseEccc(
      { features: [ecccFeature('issued', zone), ecccFeature('ended', zone), ecccFeature('issued', elsewhere)] },
      44.65,
      -63.57,
    )
    expect(alerts).toHaveLength(1)
    expect(alerts[0].event).toBe('Special weather statement')
    expect(alerts[0].terms).toContainEqual({ label: 'Colour', value: 'Yellow' })
    expect(alerts[0].terms).toContainEqual({ label: 'Type', value: 'Statement' })
    expect(alerts[0].untilLabel).toBe('Event ends')
  })

  it('drops cancelled and duplicate DWD warnings', () => {
    const alerts = parseDwd({
      features: [dwdFeature('a'), dwdFeature('a'), dwdFeature('b', { MSGTYPE: 'Cancel' }), dwdFeature('c', { STATUS: 'Test' })],
    })
    expect(alerts.map((a) => a.id)).toEqual(['a'])
    expect(alerts[0].event).toBe('FROST')
  })

  it('asks DWD for a lon/lat point', () => {
    const url = new URL(dwdAlertsUrl(52.5, 13.4))
    expect(url.searchParams.get('CQL_FILTER')).toBe('INTERSECTS(THE_GEOM,SRID=4326;POINT(13.4000 52.5000))')
  })
})

describe('fetchWarnings', () => {
  const fetchMock = vi.fn<typeof fetch>()
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

  beforeEach(() => {
    clearWarningsCache()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('returns nothing, without asking, where no service is connected', async () => {
    expect(await fetchWarnings({ lat: 48.85, lon: 2.35, countryCode: 'FR', origin: 'search' })).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reads South African warnings through the SAWS relay, dated when SAWS was read', async () => {
    const retrievedAt = new Date(Date.now() - 20 * 60_000).toISOString()
    fetchMock.mockResolvedValue(
      json({
        version: 1,
        retrievedAt,
        status: 'ok',
        alerts: [
          {
            id: 'a',
            event: 'Severe Thunderstorms',
            expires: new Date(Date.now() + 3_600_000).toISOString(),
            areas: ['City of Tshwane'],
            polygons: [square(28, -26, 28.5, -25.5)],
          },
        ],
      }),
    )
    const [outcome] = await fetchWarnings({ lat: -25.75, lon: 28.19, countryCode: 'ZA', origin: 'search' })
    expect(String(fetchMock.mock.calls[0][0])).toBe(SAWS_RELAY_URL)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(outcome).toMatchObject({ status: 'ok', retrievedAt: new Date(retrievedAt) })
    expect(outcome.status === 'ok' && outcome.alerts.map((a) => a.event)).toEqual(['Severe Thunderstorms'])
  })

  it('reports a missing SAWS copy as an error, not as no warnings', async () => {
    fetchMock.mockResolvedValue(new Response('Not found', { status: 404 }))
    const [outcome] = await fetchWarnings({ lat: -25.75, lon: 28.19, countryCode: 'ZA', origin: 'search' })
    expect(outcome).toMatchObject({ status: 'error', message: 'Tempest’s copy of the SAWS warnings is unavailable (HTTP 404).' })
  })

  it('treats an NWS "out of bounds" answer as not covered', async () => {
    fetchMock.mockImplementation(async (url) =>
      String(url).includes('weather.gov')
        ? json({ title: 'Invalid Parameter', detail: 'Parameter "point" is invalid: out of bounds' }, 400)
        : json({ features: [] }),
    )
    // Toronto: the NWS declines, Canada's zone layer has no zone here in this fake.
    expect(await fetchWarnings({ lat: 43.65, lon: -79.38, origin: 'globe' })).toEqual([])
  })

  it('reports a covered place with no alerts as covered and empty', async () => {
    fetchMock.mockResolvedValue(json({ features: [] }))
    const [outcome] = await fetchWarnings({ lat: 39.74, lon: -104.99, countryCode: 'US', origin: 'search' })
    expect(outcome).toMatchObject({ status: 'ok', alerts: [], source: { id: 'nws' } })
  })

  it('never reads a malformed feed as "no warnings"', async () => {
    fetchMock.mockResolvedValue(json({ hello: 'world' }))
    const [outcome] = await fetchWarnings({ lat: 39.74, lon: -104.99, countryCode: 'US', origin: 'search' })
    expect(outcome).toMatchObject({
      status: 'error',
      message: 'US National Weather Service sent a response Tempest could not read.',
    })
  })

  it('names rate limiting and server errors plainly', async () => {
    const place = { lat: 39.74, lon: -104.99, countryCode: 'US', origin: 'search' } as const
    fetchMock.mockResolvedValueOnce(new Response('', { status: 429 }))
    expect((await fetchWarnings(place))[0]).toMatchObject({
      status: 'error',
      message: 'US National Weather Service is limiting requests right now. Try again shortly.',
    })
    fetchMock.mockResolvedValueOnce(new Response('<html>oops</html>', { status: 502 }))
    expect((await fetchWarnings(place))[0]).toMatchObject({
      status: 'error',
      message: 'US National Weather Service returned HTTP 502.',
    })
  })

  it('reports a failing service on its own, and does not cache the failure', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('offline'))
    const place = { lat: 52.5, lon: 13.4, countryCode: 'DE', origin: 'search' } as const
    const [failed] = await fetchWarnings(place)
    expect(failed).toMatchObject({ status: 'error', message: 'Could not reach Deutscher Wetterdienst.' })

    fetchMock.mockResolvedValue(json({ features: [dwdFeature('a')] }))
    const [ok] = await fetchWarnings(place)
    expect(ok.status === 'ok' && ok.alerts.map((a) => a.event)).toEqual(['FROST'])
  })
})

describe('SAWS (Tempest’s published copy)', () => {
  const NOW = new Date('2026-12-14T10:00:00Z')
  const tshwane = square(28, -26, 28.5, -25.5)
  const alert = (o: Record<string, unknown> = {}) => ({
    id: 'a',
    event: 'Severe Thunderstorms',
    headline: null,
    level: 'Warning Level 2',
    severity: 'Minor',
    urgency: 'Future',
    certainty: 'Observed',
    msgType: 'Update',
    sent: '2026-12-14T06:36:57Z',
    onset: '2026-12-14T12:00:00Z',
    expires: '2026-12-14T19:59:59Z',
    description: 'Damage due to wind and hail.',
    instruction: 'Seek shelter.',
    areas: ['City of Tshwane'],
    polygons: [tshwane],
    ...o,
  })
  const copy = (o: Record<string, unknown> = {}) => ({
    version: 1,
    feed: 'https://caps.weathersa.co.za/Home/RssFeed',
    retrievedAt: '2026-12-14T09:50:00Z',
    status: 'ok',
    alerts: [alert()],
    ...o,
  })

  it('finds warnings whose area contains the place, with SAWS’s own level', () => {
    const parsed = parseSawsCopy(copy(), NOW)
    const [a] = sawsAlertsAt(parsed, -25.75, 28.19)
    expect(a).toMatchObject({ source: 'saws', event: 'Severe Thunderstorms', area: 'City of Tshwane', untilLabel: 'Expires' })
    expect(a.terms[0]).toEqual({ label: 'Level', value: 'Warning Level 2' })
    expect(sawsAlertsAt(parsed, -33.9, 18.4)).toEqual([])
    expect(parsed.retrievedAt.toISOString()).toBe('2026-12-14T09:50:00.000Z')
  })

  it('keeps only the newest of overlapping re-issues of the same event', () => {
    const parsed = parseSawsCopy(
      copy({
        alerts: [
          alert({ id: 'first', sent: '2026-12-14T04:00:00Z', level: 'Warning Level 2' }),
          alert({ id: 'update', sent: '2026-12-14T06:00:00Z', level: 'Warning Level 5' }),
          alert({ id: 'tomorrow', sent: '2026-12-14T06:30:00Z', onset: '2026-12-15T10:00:00Z', expires: '2026-12-15T18:00:00Z' }),
          alert({ id: 'wind', event: 'Damaging Winds', sent: '2026-12-14T03:00:00Z' }),
        ],
      }),
      NOW,
    )
    expect(sawsAlertsAt(parsed, -25.75, 28.19).map((a) => a.id)).toEqual(['update', 'tomorrow', 'wind'])
  })

  it('reports a failed check instead of "no warnings"', () => {
    expect(() => parseSawsCopy(copy({ status: 'error', message: 'the SAWS feed returned HTTP 503', alerts: [] }), NOW)).toThrow(
      'Tempest’s last check of SAWS failed (the SAWS feed returned HTTP 503).',
    )
  })

  it('keeps a partial copy and what is missing from it', () => {
    const gap = { event: 'Damaging Winds', region: 'Western Cape', published: '2026-12-13T08:00:00Z', link: 'https://x/a.xml', reason: 'gone' }
    const parsed = parseSawsCopy(copy({ status: 'partial', missing: [gap] }), NOW)
    expect(parsed.alerts).toHaveLength(1)
    expect(parsed.missing).toEqual([{ ...gap, published: new Date(gap.published) }])
    expect(parseSawsCopy(copy(), NOW).missing).toEqual([])
    // A gap that cannot be named must not pass for a complete list.
    for (const missing of [undefined, [], [gap, { event: 'x' }]]) {
      expect(() => parseSawsCopy(copy({ status: 'partial', missing }), NOW)).toThrow('could not be read')
    }
  })

  it('reports a copy too old to trust', () => {
    const old = new Date(NOW.getTime() - SAWS_MAX_AGE_MS - 3_600_000).toISOString()
    expect(() => parseSawsCopy(copy({ retrievedAt: old }), NOW)).toThrow(/3 hours old, so it may be missing new warnings/)
  })

  it('rejects an unreadable copy and drops malformed alerts', () => {
    expect(() => parseSawsCopy({ version: 2 }, NOW)).toThrow('could not be read')
    const parsed = parseSawsCopy(copy({ alerts: [alert(), alert({ id: 'bad', polygons: [[[1, 2]]] }), 'x'] }), NOW)
    expect(parsed.alerts.map((a) => a.id)).toEqual(['a'])
  })
})

describe('fetchSawsCopy with the relay', () => {
  const body = (retrievedAt: Date, status = 'ok') => ({ version: 1, retrievedAt: retrievedAt.toISOString(), status, alerts: [] })
  afterEach(() => vi.unstubAllGlobals())

  it('reads the relay first', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(body(new Date()))))
    vi.stubGlobal('fetch', fetchMock)
    const copy = await fetchSawsCopy(undefined, 'https://relay.example/saws-warnings.json')
    expect(copy.via).toBe('relay')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('falls back to the published copy when the relay fails or reports an error', async () => {
    for (const relay of [
      async () => new Response('', { status: 502 }),
      async () => new Response(JSON.stringify(body(new Date(), 'error'))),
      async () => {
        throw new TypeError('Failed to fetch')
      },
    ]) {
      const fetchMock = vi.fn(async (url: string) => (url.startsWith('https://relay') ? relay() : new Response(JSON.stringify(body(new Date())))))
      vi.stubGlobal('fetch', fetchMock)
      const copy = await fetchSawsCopy(undefined, 'https://relay.example/saws-warnings.json')
      expect(copy.via).toBe('copy')
      expect(fetchMock).toHaveBeenCalledTimes(2)
    }
  })

  it('uses only the copy when no relay is configured', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify(body(new Date()))))
    vi.stubGlobal('fetch', fetchMock)
    expect((await fetchSawsCopy(undefined, '')).via).toBe('copy')
    expect(String(fetchMock.mock.calls[0][0])).toContain('data/saws-warnings.json')
  })
})
