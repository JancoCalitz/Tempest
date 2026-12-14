import type { DailyPoint, Forecast, HourlyPoint } from '../types/weather'

// Trimmed from a real response (Cape Town, 2026-12-14).
export const forecastBody = {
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

/** Midnight UTC, 14 Dec 2026: start of the synthetic forecast. */
export const SYNTHETIC_START = Date.UTC(2026, 11, 14, 0)
const H = 3_600_000

/**
 * A complete 16-day forecast in UTC with predictable values: temperature
 * climbs through each day, every fifth hour lacks a precipitation chance.
 */
export function syntheticForecast(overrides: Partial<Forecast> = {}): Forecast {
  const hourly: HourlyPoint[] = Array.from({ length: 16 * 24 }, (_, i) => ({
    time: new Date(SYNTHETIC_START + i * H),
    temperature: 10 + (i % 24) / 2,
    precipitationProbability: i % 5 === 0 ? null : 20,
    precipitation: 0,
    weatherCode: 2,
    windSpeed: 12,
    windDirection: 270,
    windGusts: 25,
    apparentTemperature: 9 + (i % 24) / 2,
    humidity: 70,
    dewPoint: 6,
    cloudCover: 40,
    uvIndex: 2,
    visibility: 24_000,
    cape: 0,
  }))
  const daily: DailyPoint[] = Array.from({ length: 16 }, (_, i) => ({
    date: new Date(SYNTHETIC_START + i * 24 * H),
    weatherCode: 61,
    temperatureMax: 20,
    temperatureMin: 9,
    precipitationSum: 2.5,
    precipitationProbabilityMax: 60,
    windSpeedMax: 25,
    windGustsMax: 50,
    sunrise: new Date(SYNTHETIC_START + i * 24 * H + 6 * H),
    sunset: new Date(SYNTHETIC_START + i * 24 * H + 18 * H),
    uvIndexMax: 4,
    windDirectionDominant: 270,
    precipitationHours: 3,
    daylightDuration: 12 * 3600,
  }))
  return {
    gridLat: 51.5,
    gridLon: -0.12,
    elevation: 11,
    timezone: 'UTC',
    timezoneAbbreviation: 'GMT',
    current: {
      time: hourly[0].time,
      temperature: hourly[0].temperature,
      apparentTemperature: 9,
      humidity: 80,
      precipitation: 0,
      weatherCode: 2,
      cloudCover: 50,
      pressure: 1010,
      windSpeed: 12,
      windDirection: 270,
      windGusts: 30,
      isDay: true,
    },
    hourly,
    daily,
    source: { provider: 'Open-Meteo', url: 'https://open-meteo.com/', retrievedAt: new Date(SYNTHETIC_START + 9 * H) },
    ...overrides,
  }
}
