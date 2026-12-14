/**
 * South African Weather Service warnings, gathered at deploy time.
 *
 * SAWS publishes its warnings as CAP 1.2 files listed in an RSS feed
 * (https://caps.weathersa.co.za/Home/RssFeed, marked "Public Domain"). The
 * feed sends no CORS header, so a browser on another site cannot read it;
 * a scheduled GitHub Actions run fetches it, keeps the warnings that have not
 * expired, and publishes them with the site as data/saws-warnings.json.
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

export interface SawsWarningsFile {
  version: 1
  feed: string
  /** When Tempest's scheduled run read the feed. */
  retrievedAt: string
  status: 'ok' | 'error'
  message?: string
  alerts: SawsAlert[]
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

/** Warning files listed in the RSS feed, newest first, with their publication time. */
export function parseFeed(xml: string): { link: string; published: Date }[] {
  return all(xml, 'item')
    .flatMap((item) => {
      const link = first(item, 'link') ?? first(item, 'guid')
      const published = new Date(first(item, 'pubDate') ?? '')
      if (!link || Number.isNaN(published.getTime())) return []
      // Only SAWS's own warning documents, always over HTTPS.
      const url = link.replace(/^http:\/\//, 'https://')
      if (!/^https:\/\/www\.weathersa\.co\.za\/Documents\/Warnings\/[\w.-]+\.xml$/.test(url)) return []
      return [{ link: url, published }]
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

/** Reads the feed and the recent warning files. Never throws: a failure is recorded in the file. */
export async function gather(fetchText: Fetch, now = new Date()): Promise<SawsWarningsFile> {
  const base = { version: 1 as const, feed: SAWS_FEED_URL, retrievedAt: now.toISOString() }
  try {
    const res = await fetchText(SAWS_FEED_URL)
    if (!res.ok) throw new Error(`the SAWS feed returned HTTP ${res.status}`)
    const items = parseFeed(await res.text())
    if (items.length === 0) throw new Error('the SAWS feed listed no warning files')
    const since = now.getTime() - LOOKBACK_DAYS * 86_400_000
    const recent = items.filter((i) => i.published.getTime() >= since)

    const alerts: SawsAlert[] = []
    let failed = 0
    // A few at a time: polite to SAWS's server.
    for (let i = 0; i < recent.length; i += 4) {
      const batch = await Promise.all(
        recent.slice(i, i + 4).map(async ({ link }) => {
          try {
            const r = await fetchText(link)
            if (!r.ok) throw new Error(String(r.status))
            return parseCap(await r.text(), link)
          } catch {
            failed++
            return null
          }
        }),
      )
      for (const a of batch) if (a) alerts.push(a)
    }
    // Missing files could hide a warning: say so rather than publish a partial list as complete.
    if (failed > 0) throw new Error(`${failed} of ${recent.length} SAWS warning files could not be read`)
    return { ...base, status: 'ok', alerts: current(alerts, now) }
  } catch (err) {
    return { ...base, status: 'error', message: err instanceof Error ? err.message : String(err), alerts: [] }
  }
}
