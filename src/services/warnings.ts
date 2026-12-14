import type { Place } from '../types/weather'
import type { OfficialAlert, SourceOutcome, WarningSource, WarningSourceId } from '../types/warnings'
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
//
// Other countries' services (MeteoAlarm, SAWS, WMO feeds) do not allow
// browser requests, so Tempest cannot read them without a server.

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
}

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
  const ask: Record<WarningSourceId, () => Promise<OfficialAlert[] | null>> = {
    nws: () => nws(lat, lon, signal),
    eccc: () => eccc(lat, lon, known, signal),
    dwd: () => dwd(lat, lon, known, signal),
  }

  const settled = await Promise.all(
    candidateSources(place).map(async (id): Promise<SourceOutcome | null> => {
      const source = WARNING_SOURCES[id]
      try {
        const alerts = await ask[id]()
        if (!alerts) return null
        alerts.sort((a, b) => (b.issued?.getTime() ?? 0) - (a.issued?.getTime() ?? 0))
        return { source, status: 'ok', alerts, retrievedAt: new Date() }
      } catch (err) {
        if (signal?.aborted) throw err
        const message =
          err instanceof WeatherServiceError ? err.message : `${source.authority} sent a response Tempest could not read.`
        return { source, status: 'error', message }
      }
    }),
  )
  const value = settled.filter((o): o is SourceOutcome => o !== null)
  // Failures are not cached, so a retry asks again.
  if (value.every((o) => o.status === 'ok')) cache.set(key, { value, expires: Date.now() + CACHE_MS })
  return value
}
