import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  WeatherServiceError,
  clearOpenMeteoCache,
  fetchForecast,
  forecastUrl,
  parseForecast,
  searchPlaces,
} from './openMeteo'

// Trimmed from a real response (Cape Town, 2026-12-14).
const forecastBody = {
  latitude: -33.989456,
  longitude: 18.426968,
  utc_offset_seconds: 7200,
  timezone: 'Africa/Johannesburg',
  timezone_abbreviation: 'GMT+2',
  elevation: 25,
  current: {
    time: 1797237000,
    interval: 900,
    temperature_2m: 27.6,
    apparent_temperature: 28.6,
    relative_humidity_2m: 31,
    precipitation: 0,
    weather_code: 0,
    cloud_cover: 19,
    pressure_msl: 1014.3,
    wind_speed_10m: 7.6,
    wind_direction_10m: 315,
    wind_gusts_10m: 29.2,
    is_day: 1,
  },
  hourly: {
    time: [1797199200, 1797202800, 1797206400],
    temperature_2m: [16.8, 16.1, null],
    precipitation_probability: [0, null, 5],
    precipitation: [0, 0, 0.2],
    weather_code: [0, 0, 61],
    wind_speed_10m: [11.6, 9.1, 5.6],
    // wind_direction_10m deliberately missing
  },
  daily: {
    time: [1797199200, 1797285600],
    weather_code: [3, 3],
    temperature_2m_max: [28.5, 26.7],
    temperature_2m_min: [13.9, 14.8],
    precipitation_sum: [0, 0],
    precipitation_probability_max: [0, null],
    wind_speed_10m_max: [14.4, 14.6],
    wind_gusts_10m_max: [44.3, 43.2],
    sunrise: [1797218938, 1797305356],
    sunset: [1797270771, 1797357211],
    uv_index_max: [11.2, 10.9],
  },
}

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  })
}

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  clearOpenMeteoCache()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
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
    expect(() => parseForecast('nope', retrievedAt)).toThrow(/Unexpected Open-Meteo response/)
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
      message: 'Latitude must be in range of -90 to 90°.',
    })
  })

  it('distinguishes rate limiting, with retry-after', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 429, headers: { 'retry-after': '30' } }))
    await expect(fetchForecast(1, 1)).rejects.toMatchObject({ kind: 'rate-limit', retryAfter: 30 })
  })

  it('maps network failures, but lets aborts through untouched', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(fetchForecast(1, 1)).rejects.toMatchObject({ kind: 'network' })

    fetchMock.mockRejectedValueOnce(new DOMException('aborted', 'AbortError'))
    await expect(fetchForecast(2, 2)).rejects.toMatchObject({ name: 'AbortError' })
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
