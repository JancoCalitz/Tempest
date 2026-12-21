import type { Place } from '../types/weather'
import type { MissingWarning, OfficialAlert, SourceOutcome, WarningSource, WarningSourceId } from '../types/warnings'
import { WeatherServiceError } from './openMeteo'
import { abortError, withTimeout } from './http'

// Adapters for official warning feeds that are documented, free to reuse and
// readable from a browser (CORS). Each maps the provider's alerts to
// OfficialAlert without re-grading them: event names, severities and texts
// are passed through as issued.
//
// - US: NWS API, https://www.weather.gov/documentation/services-web-api (public domain)
// - Canada: MSC GeoMet OGC API, https://api.weather.gc.ca/ (Open Government Licence – Canada)
// - Germany: DWD GeoServer WFS, https://maps.dwd.de/ (GeoNutzV, source attribution)
// - South Africa: SAWS CAP feed (public domain). It blocks browser requests,
//   so Tempest reads it through its own relay (relay/, a Cloudflare Worker)
//   when the app asks, and falls back to data/saws-warnings.json, a copy the
//   deploy workflow publishes with the site (see build/sawsWarnings.ts).
//
// Other services (MeteoAlarm, WMO feeds) do not allow browser requests either.

export const WARNING_SOURCES: Record<WarningSourceId, WarningSource> = {
  nws: {
    id: 'nws',
    authority: 'US National Weather Service',
    coverage: 'United States and its territories, including nearby coastal waters',
    link: 'https://www.weather.gov/',
    attribution: 'Public domain, NOAA / National Weather Service',
  },
  eccc: {
    id: 'eccc',
    authority: 'Environment and Climate Change Canada',
    coverage: 'Canada, by public forecast region',
    link: 'https://weather.gc.ca/warnings/index_e.html',
    attribution: 'Contains information licensed under the Open Government Licence – Canada',
  },
  dwd: {
    id: 'dwd',
    authority: 'Deutscher Wetterdienst',
    coverage: 'Germany, by municipality (land areas)',
    link: 'https://www.dwd.de/warnungen',
    attribution: 'Quelle: Deutscher Wetterdienst',
    language: 'German',
  },
  saws: {
    id: 'saws',
    authority: 'South African Weather Service',
    coverage: 'South Africa, by warning area',
    link: 'https://www.weathersa.co.za/',
    attribution: '', // set below: it depends on whether the relay is configured
  },
}

/**
 * Tempest's SAWS relay (relay/, a Cloudflare Worker): reads the feed when the
 * app asks, at most about two minutes old. Empty until it is deployed; the
 * copy published with the site is then the only source.
 */
export const SAWS_RELAY_URL: string = 'https://tempest-saws-relay.calitzjanco.workers.dev/saws-warnings.json'

WARNING_SOURCES.saws.attribution = SAWS_RELAY_URL
  ? 'Public domain. Tempest reads the SAWS feed when you open a page (at most a few minutes old); if that fails, it uses a copy that can be older'
  : 'Public domain. Tempest uses a copy of the SAWS feed that GitHub refreshes every 15 minutes at best, so it can lag behind SAWS'

/** Where to find a national service when no feed is connected. */
export const WMO_MEMBERS_URL = 'https://community.wmo.int/en/members'

const TIMEOUT_MS = 30_000
const CACHE_MS = 5 * 60_000

// ---------------------------------------------------------------- helpers

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const date = (v: unknown): Date | null => {
  if (typeof v !== 'string') return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Rough extents used only to decide which services to ask; each service then answers for itself. */
const EXTENTS: Record<WarningSourceId, [w: number, s: number, e: number, n: number][]> = {
  nws: [
    [-125.5, 24, -66.5, 49.5], // contiguous states
    [-180, 51, -129, 72], // Alaska
    [172, 51, 180, 54], // western Aleutians
    [-161, 18.5, -154, 22.5], // Hawaii
    [-68, 17.5, -64.3, 18.7], // Puerto Rico and US Virgin Islands
    [144, 13, 146.5, 21], // Guam and Northern Mariana Islands
    [-171.5, -14.7, -168, -11], // American Samoa
  ],
  eccc: [[-141.1, 41.6, -52.5, 83.2]],
  dwd: [[5.8, 47.2, 15.1, 55.1]],
  saws: [[16.3, -35, 33, -22]],
}

const COUNTRY_SOURCE: Record<string, WarningSourceId> = {
  US: 'nws',
  PR: 'nws',
  VI: 'nws',
  GU: 'nws',
  AS: 'nws',
  MP: 'nws',
  CA: 'eccc',
  DE: 'dwd',
  ZA: 'saws',
}

/** Services worth asking for a place: by country when geocoding gave one, else by extent. */
export function candidateSources(place: Pick<Place, 'lat' | 'lon' | 'countryCode'>): WarningSourceId[] {
  const code = place.countryCode?.toUpperCase()
  if (code) return COUNTRY_SOURCE[code] ? [COUNTRY_SOURCE[code]] : []
  return (Object.keys(EXTENTS) as WarningSourceId[]).filter((id) =>
    EXTENTS[id].some(([w, s, e, n]) => place.lon >= w && place.lon <= e && place.lat >= s && place.lat <= n),
  )
}

type Ring = number[][]

function inRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Point in a GeoJSON Polygon or MultiPolygon, holes included. */
export function containsPoint(geometry: unknown, lon: number, lat: number): boolean {
  if (!isObject(geometry) || !Array.isArray(geometry.coordinates)) return false
  const polygons: Ring[][] =
    geometry.type === 'Polygon'
      ? [geometry.coordinates as Ring[]]
      : geometry.type === 'MultiPolygon'
        ? (geometry.coordinates as Ring[][])
        : []
  return polygons.some(
    (rings) => rings.length > 0 && inRing(lon, lat, rings[0]) && !rings.slice(1).some((hole) => inRing(lon, lat, hole)),
  )
}

class OutOfBounds extends Error {}

async function getJson(url: string, authority: string, signal?: AbortSignal, accept = 'application/json'): Promise<Json> {
  const limit = withTimeout(signal, TIMEOUT_MS)
  try {
    return await readJson(url, authority, limit, accept)
  } catch (err) {
    if (signal?.aborted) throw abortError()
    throw err
  } finally {
    limit.done()
  }
}

async function readJson(url: string, authority: string, limit: ReturnType<typeof withTimeout>, accept: string): Promise<Json> {
  let response: Response
  try {
    response = await fetch(url, { signal: limit.signal, headers: { Accept: accept } })
  } catch {
    if (limit.timedOut()) throw new WeatherServiceError('network', `${authority} did not answer in time.`)
    throw new WeatherServiceError('network', `Could not reach ${authority}.`)
  }
  if (response.status === 429) {
    throw new WeatherServiceError('rate-limit', `${authority} is limiting requests right now. Try again shortly.`)
  }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw response.ok
      ? new WeatherServiceError('invalid-response', `${authority} returned an unreadable response.`)
      : new WeatherServiceError('provider', `${authority} returned HTTP ${response.status}.`)
  }
  if (response.status === 400 && isObject(body) && /out of bounds/i.test(String(body.detail ?? ''))) {
    throw new OutOfBounds()
  }
  if (!response.ok) throw new WeatherServiceError('provider', `${authority} returned HTTP ${response.status}.`)
  if (!isObject(body)) throw new WeatherServiceError('invalid-response', `${authority} sent a response Tempest could not read.`)
  return body
}

/** A feed whose alert list is missing or malformed. Never read as "no warnings". */
class MalformedFeed extends Error {}

/** GeoJSON features. An empty list is an answer; a missing one is not. */
function features(body: Json): Json[] {
  if (!Array.isArray(body.features)) throw new MalformedFeed('The response has no feature list.')
  return body.features.filter(isObject)
}
const props = (f: Json): Json => (isObject(f.properties) ? f.properties : {})

function terms(pairs: [string, unknown][]): OfficialAlert['terms'] {
  return pairs.flatMap(([label, v]) => {
    const value = text(v)
    return value ? [{ label, value }] : []
  })
}

// --------------------------------------------------------------------- NWS

export function nwsUrl(lat: number, lon: number): string {
  return `https://api.weather.gov/alerts/active?status=actual&point=${lat.toFixed(4)},${lon.toFixed(4)}`
}

export function parseNws(body: Json, lat: number, lon: number): OfficialAlert[] {
  const link = `https://forecast.weather.gov/MapClick.php?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`
  return features(body).flatMap((f): OfficialAlert[] => {
    const p = props(f)
    const event = text(p.event)
    if (!event) return []
    const ends = date(p.ends)
    return [
      {
        id: text(p.id) ?? text(f.id) ?? event,
        source: 'nws',
        event,
        headline: text(p.headline),
        terms: terms([
          ['Severity', p.severity],
          ['Certainty', p.certainty],
          ['Urgency', p.urgency],
        ]),
        issued: date(p.sent),
        onset: date(p.onset) ?? date(p.effective),
        until: ends ?? date(p.expires),
        untilLabel: ends ? 'Ends' : 'Expires',
        area: text(p.areaDesc),
        description: text(p.description),
        instruction: text(p.instruction),
        link,
      },
    ]
  })
}

async function nws(lat: number, lon: number, signal?: AbortSignal): Promise<OfficialAlert[] | null> {
  try {
    return parseNws(await getJson(nwsUrl(lat, lon), WARNING_SOURCES.nws.authority, signal, 'application/geo+json'), lat, lon)
  } catch (err) {
    // The NWS answers "out of bounds" for points it does not cover.
    if (err instanceof OutOfBounds) return null
    throw err
  }
}

// -------------------------------------------------------------------- ECCC

const GEOMET = 'https://api.weather.gc.ca/collections'

function bbox(lat: number, lon: number): string {
  const d = 0.01
  return [lon - d, lat - d, lon + d, lat + d].map((v) => v.toFixed(4)).join(',')
}

export function ecccAlertsUrl(lat: number, lon: number): string {
  return `${GEOMET}/weather-alerts/items?f=json&lang=en&limit=100&bbox=${bbox(lat, lon)}`
}

export function ecccZonesUrl(lat: number, lon: number): string {
  return `${GEOMET}/public-standard-forecast-zones/items?f=json&limit=10&bbox=${bbox(lat, lon)}`
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function parseEccc(body: Json, lat: number, lon: number): OfficialAlert[] {
  return features(body).flatMap((f): OfficialAlert[] => {
    const p = props(f)
    const event = text(p.alert_name_en)
    // Ended alerts stay in the feed for a while; only zones containing the point count.
    if (!event || p.status_en === 'ended' || !containsPoint(f.geometry, lon, lat)) return []
    const ends = date(p.event_end_datetime)
    const colour = text(p.risk_colour_en)
    return [
      {
        id: text(f.id) ?? event,
        source: 'eccc',
        event: capitalise(event),
        headline: null,
        // GeoMet gives these in lower case ("statement", "issued").
        terms: terms(
          (
            [
              ['Type', p.alert_type],
              ['Colour', colour],
              ['Confidence', p.confidence_en],
              ['Impact', p.impact_en],
              ['Alert status', p.status_en],
            ] as [string, unknown][]
          ).map(([label, v]) => [label, typeof v === 'string' ? capitalise(v) : v]),
        ),
        issued: date(p.publication_datetime),
        onset: null,
        until: ends ?? date(p.expiration_datetime),
        untilLabel: ends ? 'Event ends' : 'Expires',
        area: text(p.feature_name_en),
        description: text(p.alert_text_en),
        instruction: null,
        link: WARNING_SOURCES.eccc.link,
      },
    ]
  })
}

async function eccc(lat: number, lon: number, knownCovered: boolean, signal?: AbortSignal): Promise<OfficialAlert[] | null> {
  const authority = WARNING_SOURCES.eccc.authority
  const [alerts, covered] = await Promise.all([
    getJson(ecccAlertsUrl(lat, lon), authority, signal),
    knownCovered
      ? Promise.resolve(true)
      : getJson(ecccZonesUrl(lat, lon), authority, signal).then((z) =>
          features(z).some((f) => containsPoint(f.geometry, lon, lat)),
        ),
  ])
  return covered ? parseEccc(alerts, lat, lon) : null
}

// --------------------------------------------------------------------- DWD

const DWD_WFS = 'https://maps.dwd.de/geoserver/dwd/ows'
const DWD_FIELDS = [
  'IDENTIFIER',
  'STATUS',
  'MSGTYPE',
  'EVENT',
  'HEADLINE',
  'SEVERITY',
  'CERTAINTY',
  'URGENCY',
  'SENT',
  'ONSET',
  'EXPIRES',
  'AREADESC',
  'DESCRIPTION',
  'INSTRUCTION',
  'WEB',
]

function dwdUrl(typeName: string, geom: string, lat: number, lon: number, fields: string[], count?: number): string {
  const params = new URLSearchParams({
    service: 'WFS',
    version: '2.0.0',
    request: 'GetFeature',
    typeName,
    outputFormat: 'application/json',
    propertyName: fields.join(','),
    // SRID makes the point lon/lat; without it GeoServer reads lat/lon.
    CQL_FILTER: `INTERSECTS(${geom},SRID=4326;POINT(${lon.toFixed(4)} ${lat.toFixed(4)}))`,
  })
  if (count) params.set('count', String(count))
  return `${DWD_WFS}?${params}`
}

export const dwdAlertsUrl = (lat: number, lon: number) => dwdUrl('dwd:Warnungen_Gemeinden', 'THE_GEOM', lat, lon, DWD_FIELDS)
export const dwdCoverageUrl = (lat: number, lon: number) =>
  dwdUrl('dwd:Warngebiete_Kreise', 'SHAPE', lat, lon, ['WARNCELLID'], 1)

export function parseDwd(body: Json): OfficialAlert[] {
  const seen = new Set<string>()
  return features(body).flatMap((f): OfficialAlert[] => {
    const p = props(f)
    const event = text(p.EVENT)
    const id = text(p.IDENTIFIER) ?? text(f.id) ?? event
    if (!event || !id || p.STATUS !== 'Actual' || p.MSGTYPE === 'Cancel' || seen.has(id)) return []
    seen.add(id)
    return [
      {
        id,
        source: 'dwd',
        event,
        headline: text(p.HEADLINE),
        terms: terms([
          ['Severity', p.SEVERITY],
          ['Certainty', p.CERTAINTY],
          ['Urgency', p.URGENCY],
        ]),
        issued: date(p.SENT),
        onset: date(p.ONSET),
        until: date(p.EXPIRES),
        untilLabel: 'Expires',
        area: text(p.AREADESC),
        description: text(p.DESCRIPTION),
        instruction: text(p.INSTRUCTION),
        link: text(p.WEB) ?? WARNING_SOURCES.dwd.link,
      },
    ]
  })
}

async function dwd(lat: number, lon: number, knownCovered: boolean, signal?: AbortSignal): Promise<OfficialAlert[] | null> {
  const authority = WARNING_SOURCES.dwd.authority
  const [alerts, covered] = await Promise.all([
    getJson(dwdAlertsUrl(lat, lon), authority, signal),
    knownCovered
      ? Promise.resolve(true)
      : getJson(dwdCoverageUrl(lat, lon), authority, signal).then((c) => features(c).length > 0),
  ])
  return covered ? parseDwd(alerts) : null
}

// ------------------------------------------------------------------- entry

const cache = new Map<string, { value: SourceOutcome[]; expires: number }>()

// -------------------------------------------------------------------- SAWS

/** Older than this, Tempest's copy may be missing new warnings: it is reported, not shown as current. */
export const SAWS_MAX_AGE_MS = 2 * 3_600_000
const SAWS_COPY = 'Tempest’s copy of the SAWS warnings'

export function sawsUrl(): string {
  return `${import.meta.env.BASE_URL}data/saws-warnings.json`
}

export interface SawsCopy {
  retrievedAt: Date
  alerts: SawsCopyAlert[]
  /** Warnings SAWS lists that could not be read; empty when the list is complete. */
  missing: MissingWarning[]
  /** Read live through the relay, or from the copy published with the site. */
  via: 'relay' | 'copy'
}

export interface SawsCopyAlert {
  id: string
  event: string
  headline: string | null
  level: string | null
  severity: string | null
  urgency: string | null
  certainty: string | null
  msgType: string | null
  sent: Date | null
  onset: Date | null
  expires: Date
  description: string | null
  instruction: string | null
  areas: string[]
  /** [lon, lat] rings, one per area. */
  polygons: number[][][]
}

const isRing = (r: unknown): r is number[][] =>
  Array.isArray(r) &&
  r.length >= 4 &&
  r.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n)))

/** The named gaps in a partial copy. Throws when one is malformed: a gap must never go unmentioned. */
function parseMissing(body: Json): MissingWarning[] {
  if (body.status === 'ok') return []
  const list = Array.isArray(body.missing) ? body.missing : []
  const missing = list.filter(isObject).flatMap((m): MissingWarning[] => {
    const event = text(m.event)
    const published = date(m.published)
    const link = text(m.link)
    if (!event || !published || !link) return []
    return [{ event, region: text(m.region), published, link, reason: m.reason === 'gone' ? 'gone' : 'unread' }]
  })
  if (missing.length === 0 || missing.length !== list.length) {
    throw new WeatherServiceError('invalid-response', `${SAWS_COPY} could not be read.`)
  }
  return missing
}

/** Validates the published copy. A failed or stale copy is an error, never "no warnings". */
export function parseSawsCopy(body: Json, now = new Date()): SawsCopy {
  const retrievedAt = date(body.retrievedAt)
  if (body.version !== 1 || !retrievedAt || !Array.isArray(body.alerts)) {
    throw new WeatherServiceError('invalid-response', `${SAWS_COPY} could not be read.`)
  }
  if (body.status !== 'ok' && body.status !== 'partial') {
    const why = text(body.message)
    throw new WeatherServiceError('provider', `Tempest’s last check of SAWS failed${why ? ` (${why})` : ''}.`)
  }
  const age = now.getTime() - retrievedAt.getTime()
  if (age > SAWS_MAX_AGE_MS) {
    const hours = Math.round(age / 3_600_000)
    throw new WeatherServiceError('provider', `${SAWS_COPY} is ${hours} hours old, so it may be missing new warnings.`)
  }
  const alerts = body.alerts.filter(isObject).flatMap((a): SawsCopyAlert[] => {
    const id = text(a.id)
    const event = text(a.event)
    const expires = date(a.expires)
    const polygons = Array.isArray(a.polygons) ? a.polygons.filter(isRing) : []
    if (!id || !event || !expires || polygons.length === 0) return []
    const areas = Array.isArray(a.areas) ? a.areas.map((x) => (typeof x === 'string' ? x : '')) : []
    return [
      {
        id,
        event,
        headline: text(a.headline),
        level: text(a.level),
        severity: text(a.severity),
        urgency: text(a.urgency),
        certainty: text(a.certainty),
        msgType: text(a.msgType),
        sent: date(a.sent),
        onset: date(a.onset),
        expires,
        description: text(a.description),
        instruction: text(a.instruction),
        areas,
        polygons,
      },
    ]
  })
  return { retrievedAt, alerts, missing: parseMissing(body), via: 'copy' }
}

/**
 * Alerts whose area contains the point. SAWS marks re-issues as "Update"
 * without naming the warning they replace, so where two warnings for the same
 * event overlap in time here, only the most recently issued one is kept.
 */
export function sawsAlertsAt(copy: SawsCopy, lat: number, lon: number): OfficialAlert[] {
  const here = copy.alerts.flatMap((a) => {
    const inside = a.polygons.flatMap((ring, i) =>
      containsPoint({ type: 'Polygon', coordinates: [ring] }, lon, lat) ? [a.areas[i] ?? ''] : [],
    )
    return inside.length > 0 ? [{ alert: a, areas: inside }] : []
  })
  const newest = (x: SawsCopyAlert) => x.sent?.getTime() ?? 0
  const kept = here.filter(
    ({ alert: a }) =>
      !here.some(
        ({ alert: b }) =>
          b !== a &&
          b.event === a.event &&
          newest(b) > newest(a) &&
          (b.onset?.getTime() ?? -Infinity) < a.expires.getTime() &&
          (a.onset?.getTime() ?? -Infinity) < b.expires.getTime(),
      ),
  )
  return kept.map(({ alert: a, areas }) => ({
    id: a.id,
    source: 'saws' as const,
    event: a.event,
    headline: a.headline,
    terms: terms([
      ['Level', a.level],
      ['Severity', a.severity],
      ['Urgency', a.urgency],
      ['Certainty', a.certainty],
    ]),
    issued: a.sent,
    onset: a.onset,
    until: a.expires,
    untilLabel: 'Expires',
    area: [...new Set(areas.filter(Boolean))].join('; ') || null,
    description: a.description,
    instruction: a.instruction,
    link: WARNING_SOURCES.saws.link,
  }))
}

async function readSawsJson(url: string, what: string, signal: AbortSignal | undefined, timeoutMs: number): Promise<SawsCopy> {
  const limit = withTimeout(signal, timeoutMs)
  try {
    let response: Response
    try {
      response = await fetch(url, { signal: limit.signal, cache: 'no-store' })
    } catch {
      if (signal?.aborted) throw abortError()
      throw new WeatherServiceError('network', `Could not load ${what}.`)
    }
    if (!response.ok) throw new WeatherServiceError('provider', `${what} is unavailable (HTTP ${response.status}).`)
    let body: unknown
    try {
      body = await response.json()
    } catch {
      if (signal?.aborted) throw abortError()
      throw new WeatherServiceError('invalid-response', `${what} could not be read.`)
    }
    if (!isObject(body)) throw new WeatherServiceError('invalid-response', `${what} could not be read.`)
    return parseSawsCopy(body)
  } finally {
    limit.done()
  }
}

/** How long the relay gets before the published copy is used instead. */
export const SAWS_RELAY_TIMEOUT_MS = 8_000

/**
 * SAWS warnings: live through the relay when it is configured and answers,
 * otherwise the copy published with the site. Each is validated the same way;
 * a failed or stale answer is an error, never "no warnings".
 */
export async function fetchSawsCopy(signal?: AbortSignal, relayUrl: string = SAWS_RELAY_URL): Promise<SawsCopy> {
  if (relayUrl) {
    try {
      const live = await readSawsJson(relayUrl, 'the SAWS relay', signal, SAWS_RELAY_TIMEOUT_MS)
      return { ...live, via: 'relay' }
    } catch (err) {
      if (signal?.aborted) throw err
      // Fall through to the published copy.
    }
  }
  return readSawsJson(sawsUrl(), SAWS_COPY, signal, TIMEOUT_MS)
}

export function clearWarningsCache() {
  cache.clear()
}

/**
 * Official warnings for a place from every connected service that covers it.
 * An empty result means no connected service covers the place, which is not
 * the same as "no warnings". Alerts are sorted by issue time, newest first.
 */
export async function fetchWarnings(place: Place, signal?: AbortSignal): Promise<SourceOutcome[]> {
  const key = `${place.lat.toFixed(3)},${place.lon.toFixed(3)},${place.countryCode ?? ''}`
  const hit = cache.get(key)
  if (hit && hit.expires > Date.now()) return hit.value

  const known = Boolean(place.countryCode)
  const { lat, lon } = place
  let sawsCopy: SawsCopy | null = null
  const ask: Record<WarningSourceId, () => Promise<OfficialAlert[] | null>> = {
    nws: () => nws(lat, lon, signal),
    eccc: () => eccc(lat, lon, known, signal),
    dwd: () => dwd(lat, lon, known, signal),
    saws: async () => {
      sawsCopy = await fetchSawsCopy(signal)
      return sawsAlertsAt(sawsCopy, lat, lon)
    },
  }

  const settled = await Promise.all(
    candidateSources(place).map(async (id): Promise<SourceOutcome | null> => {
      const source = WARNING_SOURCES[id]
      try {
        const alerts = await ask[id]()
        if (!alerts) return null
        alerts.sort((a, b) => (b.issued?.getTime() ?? 0) - (a.issued?.getTime() ?? 0))
        // Report when SAWS was actually read, not when this page loaded the copy.
        const copy = id === 'saws' ? sawsCopy : null
        return { source, status: 'ok', alerts, missing: copy?.missing ?? [], retrievedAt: copy?.retrievedAt ?? new Date() }
      } catch (err) {
        if (signal?.aborted) throw err
        const message =
          err instanceof WeatherServiceError ? err.message : `${source.authority} sent a response Tempest could not read.`
        return { source, status: 'error', message }
      }
    }),
  )
  const value = settled.filter((o): o is SourceOutcome => o !== null)
  // Failures and warnings that may be readable next time are not cached, so a retry asks again.
  const complete = value.every((o) => o.status === 'ok' && !o.missing?.some((m) => m.reason === 'unread'))
  if (complete) cache.set(key, { value, expires: Date.now() + CACHE_MS })
  return value
}
