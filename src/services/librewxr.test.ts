import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchImageFrames, latestObserved, tileTemplate, type ImageFrame } from './librewxr'
import { WeatherServiceError } from './openMeteo'

const T = 1_797_262_800

function index(overrides: Record<string, unknown> = {}) {
  return {
    version: '2.0',
    host: 'https://elsewhere.example',
    radar: {
      past: [
        { time: T, path: `/v2/radar/${T}` },
        { time: T - 600, path: `/v2/radar/${T - 600}` },
      ],
      nowcast: [{ time: T + 600, path: `/v2/radar/${T + 600}` }],
    },
    satellite: { infrared: [{ time: T - 3600, path: `/v2/satellite/${T - 3600}` }] },
    ...overrides,
  }
}

function respond(body: unknown, status = 200) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchImageFrames', () => {
  it('reads observed then nowcast rain frames, oldest first, and satellite frames', async () => {
    respond(index())
    const frames = await fetchImageFrames()
    expect(frames.rain.map((f) => [f.time.getTime() / 1000, f.kind])).toEqual([
      [T - 600, 'observed'],
      [T, 'observed'],
      [T + 600, 'nowcast'],
    ])
    expect(frames.satellite).toHaveLength(1)
    expect(frames.satellite[0].path).toBe(`/v2/satellite/${T - 3600}`)
  })

  it('drops entries without a time or with an unexpected path', async () => {
    respond(
      index({
        radar: {
          past: [
            { time: T, path: `/v2/radar/${T}` },
            { time: 'soon', path: `/v2/radar/${T}` },
            { time: T, path: 'https://evil.example/x' },
            { time: T, path: `/v2/radar/${T}/../../x` },
            null,
          ],
        },
      }),
    )
    const frames = await fetchImageFrames()
    expect(frames.rain).toHaveLength(1)
  })

  it('gives no satellite frames when the list is missing', async () => {
    respond(index({ satellite: undefined }))
    expect((await fetchImageFrames()).satellite).toEqual([])
  })

  it('treats a response without a frame list as unreadable, not as "no rain"', async () => {
    respond({ version: '2.0' })
    await expect(fetchImageFrames()).rejects.toMatchObject({ kind: 'invalid-response' })
  })

  it('reports HTTP errors and rate limiting', async () => {
    respond({}, 503)
    await expect(fetchImageFrames()).rejects.toThrow('LibreWXR returned HTTP 503.')
    respond({}, 429)
    await expect(fetchImageFrames()).rejects.toMatchObject({ kind: 'rate-limit' })
  })

  it('reports a network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const err = await fetchImageFrames().catch((e: unknown) => e)
    expect(err).toBeInstanceOf(WeatherServiceError)
    expect((err as Error).message).toBe('Could not reach LibreWXR.')
  })

  it('passes a caller cancel through as an abort', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('x', 'AbortError')))
    const controller = new AbortController()
    controller.abort()
    await expect(fetchImageFrames(controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('tileTemplate', () => {
  const rain: ImageFrame = { time: new Date(T * 1000), path: `/v2/radar/${T}`, kind: 'observed' }
  const satellite: ImageFrame = { time: new Date(T * 1000), path: `/v2/satellite/${T}`, kind: 'observed' }

  it('always points at the LibreWXR API, whatever host the index names', () => {
    expect(tileTemplate(rain)).toBe(`https://api.librewxr.net/v2/radar/${T}/256/{z}/{x}/{y}/2/1_0.png`)
  })

  it('adds lightning dots to rain frames on request', () => {
    expect(tileTemplate(rain, { lightning: true })).toMatch(/1_0\.png\?lightning=dots$/)
  })

  it('uses the satellite tile path for satellite frames', () => {
    expect(tileTemplate(satellite, { lightning: true })).toBe(
      `https://api.librewxr.net/v2/satellite/${T}/256/{z}/{x}/{y}/0/0_0.png`,
    )
  })
})

describe('latestObserved', () => {
  it('finds the newest observed frame before the nowcast', () => {
    const f = (kind: ImageFrame['kind']): ImageFrame => ({ time: new Date(0), path: '/v2/radar/0', kind })
    expect(latestObserved([f('observed'), f('observed'), f('nowcast')])).toBe(1)
    expect(latestObserved([f('nowcast')])).toBe(0)
    expect(latestObserved([])).toBe(-1)
  })
})
