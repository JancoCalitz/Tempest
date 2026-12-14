import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  RETRY,
  WeatherServiceError,
  clearOpenMeteoCache,
  fetchForecast,
  forecastUrl,
  parseForecast,
  searchPlaces,
} from './openMeteo'
import { forecastBody } from '../test/fixtures'

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  })
}

const fetchMock = vi.fn<typeof fetch>()

const DEFAULT_RETRY = { ...RETRY, delays: [...RETRY.delays] }

beforeEach(() => {
  clearOpenMeteoCache()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  // Real backoff waits would make the suite slow; the policy is the same.
  Object.assign(RETRY, { ...DEFAULT_RETRY, delays: [1, 1] })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('parseForecast', () => {
  const retrievedAt = new Date('2026-12-14T08:31:00Z')
  const f = parseForecast(forecastBody, retrievedAt)

  it('maps current conditions with source metadata', () => {
    expect(f.timezone).toBe('Africa/Johannesburg')
    expect(f.elevation).toBe(25)
    expect(f.current.time.toISOString()).toBe('2026-12-14T08:30:00.000Z')
    expect(f.current.temperature).toBe(27.6)
    expect(f.current.isDay).toBe(true)
    expect(f.source).toEqual({ provider: 'Open-Meteo', url: 'https://open-meteo.com/', retrievedAt })
  })

  it('keeps gaps as null instead of zero, including whole missing columns', () => {
    expect(f.hourly).toHaveLength(3)
    expect(f.hourly[2].temperature).toBeNull()
    expect(f.hourly[1].precipitationProbability).toBeNull()
    expect(f.hourly.every((h) => h.windDirection === null)).toBe(true)
    expect(f.daily[1].precipitationProbabilityMax).toBeNull()
  })

  it('converts daily unix times to dates', () => {
    expect(f.daily[0].sunrise?.toISOString()).toBe(new Date(1797218938 * 1000).toISOString())
    expect(f.daily[0].uvIndexMax).toBe(11.2)
  })

  it('treats the -9999 elevation sentinel as unknown', () => {
    expect(parseForecast({ ...forecastBody, elevation: -9999 }, retrievedAt).elevation).toBeNull()
  })

  it('rejects structurally broken responses', () => {
    expect(() => parseForecast({ ...forecastBody, current: undefined }, retrievedAt)).toThrow(WeatherServiceError)
    expect(() => parseForecast('nope', retrievedAt)).toThrow(/Open-Meteo sent a response Tempest could not read/)
  })
})

describe('fetchForecast', () => {
  it('requests local-timezone data and caches by ~1 km grid', async () => {
    fetchMock.mockImplementation(async () => jsonResponse(forecastBody))
    const a = await fetchForecast(-33.9212, 18.4241)
    const b = await fetchForecast(-33.9239, 18.4179) // same 0.01° cell
    const c = await fetchForecast(-33.9351, 18.4241) // next cell south
    expect(c).not.toBe(a)
    expect(a).toBe(b)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    const url = new URL(String(fetchMock.mock.calls[0][0]))
    expect(url.searchParams.get('timezone')).toBe('auto')
    expect(url.searchParams.get('timeformat')).toBe('unixtime')
    expect(url.searchParams.get('forecast_days')).toBe('16')
  })

  it('reports provider errors with their reason', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: true, reason: 'Latitude must be in range of -90 to 90°.' }, { status: 400 }),
    )
    await expect(fetchForecast(1, 1)).rejects.toMatchObject({
      kind: 'provider',
      message: 'Open-Meteo reported: Latitude must be in range of -90 to 90°.',
    })
    // A 4xx is the request's fault: no retry.
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('distinguishes rate limiting, with retry-after', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 429, headers: { 'retry-after': '30' } }))
    await expect(fetchForecast(1, 1)).rejects.toMatchObject({ kind: 'rate-limit', retryAfter: 30 })
  })

  it('maps network failures after retrying, but lets a cancel through untouched', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(fetchForecast(1, 1)).rejects.toMatchObject({ kind: 'network' })
    expect(fetchMock).toHaveBeenCalledTimes(3)

    fetchMock.mockReset()
    const controller = new AbortController()
    fetchMock.mockImplementation((_url, init) => {
      controller.abort()
      return Promise.reject(init?.signal?.reason ?? new DOMException('aborted', 'AbortError'))
    })
    await expect(fetchForecast(2, 2, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('retries an overloaded server and succeeds', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ error: true, reason: 'The service is overloaded' }, { status: 503 }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(jsonResponse(forecastBody))
    const f = await fetchForecast(3, 3)
    expect(f.hourly.length).toBeGreaterThan(0)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('gives up after two retries with a readable message', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse({ error: true, reason: 'The service is overloaded' }, { status: 503 })),
    )
    await expect(fetchForecast(4, 4)).rejects.toMatchObject({
      kind: 'provider',
      message: 'Open-Meteo reported: The service is overloaded.',
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('waits out a short Retry-After, then succeeds', async () => {
    RETRY.maxRetryAfter = 0.05
    fetchMock
      .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'retry-after': '0.02' } }))
      .mockResolvedValueOnce(jsonResponse(forecastBody))
    await expect(fetchForecast(5, 5)).resolves.toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('ends a request that hangs, and says so', async () => {
    RETRY.timeoutMs = 20
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        }),
    )
    await expect(fetchForecast(6, 6)).rejects.toMatchObject({
      kind: 'network',
      message: 'Open-Meteo did not answer within 0.02 seconds.',
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('stops waiting between retries when cancelled', async () => {
    RETRY.delays = [10_000, 10_000]
    const controller = new AbortController()
    fetchMock.mockImplementation(() => {
      setTimeout(() => controller.abort(), 5)
      return Promise.reject(new TypeError('Failed to fetch'))
    })
    await expect(fetchForecast(7, 7, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('builds a URL with rounded coordinates', () => {
    const url = new URL(forecastUrl(-33.924869, 18.424055))
    expect(url.searchParams.get('latitude')).toBe('-33.9249')
    expect(url.searchParams.get('longitude')).toBe('18.4241')
  })
})

describe('searchPlaces', () => {
  it('skips the network for queries that are too short', async () => {
    expect(await searchPlaces(' a ')).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('maps results and drops malformed entries', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        results: [
          {
            name: 'Cape Town',
            latitude: -33.92584,
            longitude: 18.42322,
            country: 'South Africa',
            country_code: 'ZA',
            admin1: 'Western Cape',
            timezone: 'Africa/Johannesburg',
          },
          { name: 'Broken', latitude: 'x', longitude: 1 },
          { name: 'Out of range', latitude: 95, longitude: 1 },
        ],
      }),
    )
    const places = await searchPlaces('Cape Town')
    expect(places).toEqual([
      {
        lat: -33.92584,
        lon: 18.42322,
        name: 'Cape Town',
        region: 'Western Cape',
        country: 'South Africa',
        countryCode: 'ZA',
        timezone: 'Africa/Johannesburg',
        origin: 'search',
      },
    ])
  })

  it('returns an empty list when the provider omits results', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ generationtime_ms: 0.07 }))
    expect(await searchPlaces('zzqxqzz')).toEqual([])
  })

  it('caches case-insensitively', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ results: [] }))
    await searchPlaces('Paris')
    await searchPlaces('  paris ')
    expect(fetchMock).toHaveBeenCalledOnce()
  })
})
