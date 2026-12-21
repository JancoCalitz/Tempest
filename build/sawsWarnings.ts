/**
 * South African Weather Service warnings, gathered at deploy time.
 *
 * SAWS publishes its warnings as CAP 1.2 files listed in an RSS feed
 * (https://caps.weathersa.co.za/Home/RssFeed, marked "Public Domain"). The
 * feed sends no CORS header, so a browser on another site cannot read it.
 * Two readers share this code: a Cloudflare Worker relay (relay/) that reads
 * it when the app asks, and a GitHub Actions run that publishes a fallback
 * copy with the site as data/saws-warnings.json.
 *
 * Pure functions only (no DOM, no imports): the CAP files are plain enough to
 * read with patterns, and anything that does not parse is dropped, never guessed.
 */

export const SAWS_FEED_URL = 'https://caps.weathersa.co.za/Home/RssFeed'
/** Warning files listed in the feed this recently are fetched; older ones have expired. */
export const LOOKBACK_DAYS = 7

export interface SawsAlert {
  id: string
  event: string
  headline: string | null
  /** SAWS's own level, e.g. "Warning Level 2"; null when not stated. */
  level: string | null
  severity: string | null
  urgency: string | null
  certainty: string | null
  msgType: string | null
  sent: string | null
  onset: string | null
  expires: string
  description: string | null
  instruction: string | null
  /** Area names as SAWS lists them, one per polygon. */
  areas: string[]
  /** One ring per area, [lon, lat] pairs. */
  polygons: number[][][]
  link: string
}

/** A warning the feed lists whose own file could not be read. */
export interface MissingFile {
  /** Event name from the feed, e.g. "Severe Thunderstorms". */
  event: string
  /** Province the file is named after; null when the name does not say. The warning can also cover its neighbours. */
  region: string | null
  published: string
  link: string
  /** "gone": SAWS answers that the file does not exist. "unread": any other failure, or not read yet. */
  reason: 'gone' | 'unread'
}

export interface SawsWarningsFile {
  version: 1
  feed: string
  /** When Tempest's scheduled run read the feed. */
  retrievedAt: string
  /** "partial": `alerts` holds what could be read and `missing` names the rest. */
  status: 'ok' | 'partial' | 'error'
  message?: string
  alerts: SawsAlert[]
  missing?: MissingFile[]
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

export function decodeXml(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
      e[0] === '#'
        ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
        : ENTITIES[e.toLowerCase()],
    )
}

/** Text of every <tag> (any namespace prefix) in order, trimmed and decoded. */
function all(xml: string, tag: string): string[] {
  const re = new RegExp(`<(?:[\\w-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, 'g')
  return [...xml.matchAll(re)].map((m) => decodeXml(m[1]).trim())
}

function first(xml: string, tag: string): string | null {
  const v = all(xml, tag)[0]
  return v ? v : null
}

function isoDate(v: string | null): string | null {
  if (!v) return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** Province codes seen at the start of SAWS file names. */
const REGIONS: Record<string, string> = {
  EC: 'Eastern Cape',
  FS: 'Free State',
  GP: 'Gauteng',
  KZN: 'KwaZulu-Natal',
  WC: 'Western Cape',
}

const regionOf = (link: string) => REGIONS[link.split('/').at(-1)!.split('_')[0]] ?? null

export interface FeedItem {
  link: string
  published: Date
  event: string
}

/** Warning files listed in the RSS feed, newest first, with their publication time and event. */
export function parseFeed(xml: string): FeedItem[] {
  return all(xml, 'item')
    .flatMap((item) => {
      const link = first(item, 'link') ?? first(item, 'guid')
      const published = new Date(first(item, 'pubDate') ?? '')
      if (!link || Number.isNaN(published.getTime())) return []
      // Only SAWS's own warning documents, always over HTTPS.
      const url = link.replace(/^http:\/\//, 'https://')
      if (!/^https:\/\/www\.weathersa\.co\.za\/Documents\/Warnings\/[\w.-]+\.xml$/.test(url)) return []
      return [{ link: url, published, event: first(item, 'title') ?? 'Unnamed warning' }]
    })
    .sort((a, b) => b.published.getTime() - a.published.getTime())
}

/** CAP "lat,lon lat,lon …" to a closed [lon, lat] ring; null when malformed. */
export function parsePolygon(text: string): number[][] | null {
  const ring: number[][] = []
  for (const pair of text.trim().split(/\s+/)) {
    const [lat, lon] = pair.split(',').map(Number)
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
    ring.push([Math.round(lon * 1e4) / 1e4, Math.round(lat * 1e4) / 1e4])
  }
  if (ring.length < 3) return null
  const [a, b] = [ring[0], ring.at(-1)!]
  if (a[0] !== b[0] || a[1] !== b[1]) ring.push([...a])
  return ring
}

/** One CAP file to an alert; null when it is not an actual, current-format met warning. */
export function parseCap(xml: string, link: string): SawsAlert | null {
  const id = first(xml, 'identifier')
  if (!id || first(xml, 'status') !== 'Actual') return null
  const msgType = first(xml, 'msgType')
  if (msgType === 'Cancel') return null
  const info = all(xml, 'info').find((i) => /^en/i.test(first(i, 'language') ?? 'en')) ?? all(xml, 'info')[0]
  if (!info) return null
  const event = first(info, 'event')
  const expires = isoDate(first(info, 'expires'))
  if (!event || !expires) return null

  let level: string | null = null
  for (const p of all(info, 'parameter')) {
    if (/alertType/i.test(first(p, 'valueName') ?? '')) level = first(p, 'value')
  }

  const areas: string[] = []
  const polygons: number[][][] = []
  for (const area of all(info, 'area')) {
    const ring = parsePolygon(first(area, 'polygon') ?? '')
    if (!ring) continue
    areas.push(first(area, 'areaDesc') ?? '')
    polygons.push(ring)
  }
  if (polygons.length === 0) return null

  const headline = first(info, 'headline')
  return {
    id,
    event,
    headline: headline && headline !== event ? headline : null,
    level,
    severity: first(info, 'severity'),
    urgency: first(info, 'urgency'),
    certainty: first(info, 'certainty'),
    msgType,
    sent: isoDate(first(xml, 'sent')),
    onset: isoDate(first(info, 'onset')),
    expires,
    description: first(info, 'description'),
    instruction: first(info, 'instruction'),
    areas,
    polygons,
    link,
  }
}

/** Alerts still in force or still to come at `now`, newest first. */
export function current(alerts: SawsAlert[], now: Date): SawsAlert[] {
  return alerts
    .filter((a) => new Date(a.expires).getTime() > now.getTime())
    .sort((a, b) => (b.sent ?? '').localeCompare(a.sent ?? ''))
}

type Fetch = (url: string) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>

/**
 * Parsed warning files by link: an alert, or null for a file that holds none
 * to show (a cancellation, a test, no area). SAWS never changes a published
 * file, so a relay can keep these and fetch only new links.
 */
export type ParsedFiles = Map<string, SawsAlert | null>

export interface GatherOptions {
  /** Files already read; they are not fetched again. */
  known?: ReadonlyMap<string, SawsAlert | null>
  /** Most new files to fetch in one call; the rest wait for the next call. */
  maxFetches?: number
}

export interface Gathered {
  file: SawsWarningsFile
  /** Every recent file read so far (known and new), for the next call. */
  files: ParsedFiles
  /** Whether any file was newly read. */
  changed: boolean
}

/**
 * Reads the feed and the recent warning files. Never throws. What can be read
 * is reported even when some files cannot; those are named in `missing`, so a
 * partial list is never taken for a complete one. It is an error only when the
 * feed itself, or every file in it, cannot be read.
 */
export async function gatherFiles(fetchText: Fetch, now = new Date(), options: GatherOptions = {}): Promise<Gathered> {
  const base = { version: 1 as const, feed: SAWS_FEED_URL, retrievedAt: now.toISOString() }
  const files: ParsedFiles = new Map()
  let changed = false
  try {
    const res = await fetchText(SAWS_FEED_URL)
    if (!res.ok) throw new Error(`the SAWS feed returned HTTP ${res.status}`)
    const items = parseFeed(await res.text())
    if (items.length === 0) throw new Error('the SAWS feed listed no warning files')
    const since = now.getTime() - LOOKBACK_DAYS * 86_400_000
    // The feed repeats some files: keep each once, with its newest listing.
    const recent = new Map<string, FeedItem>()
    for (const i of items) if (i.published.getTime() >= since && !recent.has(i.link)) recent.set(i.link, i)

    const toFetch: string[] = []
    for (const link of recent.keys()) {
      if (options.known?.has(link)) files.set(link, options.known.get(link) ?? null)
      else toFetch.push(link)
    }
    const batch = toFetch.slice(0, options.maxFetches ?? toFetch.length)

    const gone = new Set<string>()
    // A few at a time: polite to SAWS's server.
    for (let i = 0; i < batch.length; i += 4) {
      await Promise.all(
        batch.slice(i, i + 4).map(async (link) => {
          try {
            const r = await fetchText(link)
            if (r.status === 404 || r.status === 410) gone.add(link)
            if (!r.ok) return
            files.set(link, parseCap(await r.text(), link))
            changed = true
          } catch {
            // Not in `files`, so it is reported as missing below and tried again next time.
          }
        }),
      )
    }
    const missing = [...recent.values()]
      .filter((i) => !files.has(i.link))
      .map((i): MissingFile => ({
        event: i.event,
        region: regionOf(i.link),
        published: i.published.toISOString(),
        link: i.link,
        reason: gone.has(i.link) ? 'gone' : 'unread',
      }))
    const message = `${missing.length} of ${recent.size} SAWS warning files could not be read`
    if (missing.length > 0 && files.size === 0) throw new Error(message)
    const alerts = current([...files.values()].filter((a): a is SawsAlert => a !== null), now)
    // A status of its own, so a reader that does not know `missing` reports a failure rather than a complete list.
    const file: SawsWarningsFile =
      missing.length > 0 ? { ...base, status: 'partial', message, alerts, missing } : { ...base, status: 'ok', alerts }
    return { file, files, changed }
  } catch (err) {
    return {
      file: { ...base, status: 'error', message: err instanceof Error ? err.message : String(err), alerts: [] },
      files,
      changed,
    }
  }
}

/** Reads the feed and every recent warning file (the scheduled GitHub copy). */
export async function gather(fetchText: Fetch, now = new Date()): Promise<SawsWarningsFile> {
  return (await gatherFiles(fetchText, now)).file
}
