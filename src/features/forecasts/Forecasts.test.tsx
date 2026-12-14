import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ForecastProvider } from '../../app/forecast'
import { SelectionProvider } from '../../app/selection'
import { useSelection } from '../../app/selectionContext'
import type { DailyPoint, Forecast, HourlyPoint } from '../../types/weather'

const api = vi.hoisted(() => ({ fetchForecast: vi.fn<() => Promise<Forecast>>() }))
vi.mock('../../services/openMeteo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/openMeteo')>()),
  fetchForecast: api.fetchForecast,
}))

const { ForecastsWorkspace } = await import('./Forecasts')

const START = Date.UTC(2026, 11, 14, 0) // midnight UTC
const H = 3_600_000

function synthetic(): Forecast {
  const hourly: HourlyPoint[] = Array.from({ length: 16 * 24 }, (_, i) => ({
    time: new Date(START + i * H),
    temperature: 10 + (i % 24) / 2,
    precipitationProbability: i % 5 === 0 ? null : 20,
    precipitation: 0,
    weatherCode: 2,
    windSpeed: 12,
    windDirection: 270,
  }))
  const daily: DailyPoint[] = Array.from({ length: 16 }, (_, i) => ({
    date: new Date(START + i * 24 * H),
    weatherCode: 61,
    temperatureMax: 20,
    temperatureMin: 9,
    precipitationSum: 2.5,
    precipitationProbabilityMax: 60,
    windSpeedMax: 25,
    windGustsMax: 50,
    sunrise: new Date(START + i * 24 * H + 6 * H),
    sunset: new Date(START + i * 24 * H + 18 * H),
    uvIndexMax: 4,
  }))
  return {
    gridLat: 51.5,
    gridLon: -0.12,
    elevation: 11,
    timezone: 'UTC',
    timezoneAbbreviation: 'GMT',
    current: { ...hourly[0], apparentTemperature: 9, humidity: 80, cloudCover: 50, pressure: 1010, windGusts: 30, isDay: true },
    hourly,
    daily,
    source: { provider: 'Open-Meteo', url: 'https://open-meteo.com/', retrievedAt: new Date(START + 9 * H) },
  }
}

function Pick() {
  const { select } = useSelection()
  return (
    <button type="button" onClick={() => select({ lat: 51.5, lon: -0.12, name: 'London', region: 'England', country: 'United Kingdom', origin: 'search' })}>
      pick
    </button>
  )
}

function setup() {
  render(
    <SelectionProvider>
      <ForecastProvider>
        <Pick />
        <ForecastsWorkspace />
      </ForecastProvider>
    </SelectionProvider>,
  )
}

beforeEach(() => {
  api.fetchForecast.mockReset()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(START + 9.5 * H))
})

afterEach(() => vi.useRealTimers())

describe('Forecasts page', () => {
  it('asks for a location first', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'Choose a location' })).toBeInTheDocument()
  })

  it('shows 48 hours grouped by local day', async () => {
    api.fetchForecast.mockResolvedValue(synthetic())
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))

    expect(await screen.findByRole('heading', { name: 'London' })).toBeInTheDocument()
    expect(screen.getByText(/England, United Kingdom · Times are local to this location \(GMT\)/)).toBeInTheDocument()

    const hours = screen.getByRole('region', { name: 'Next 48 hours' })
    const groups = within(hours).getAllByRole('rowheader').filter((th) => th.getAttribute('scope') === 'rowgroup')
    expect(groups.map((g) => g.textContent)).toEqual(['Today', 'Tomorrow', 'Wed 16 Dec'])
    // 09:00 today → 48 hourly rows.
    expect(within(hours).getAllByRole('rowheader').filter((th) => th.getAttribute('scope') === 'row')).toHaveLength(48)
    expect(within(hours).getAllByText('—').length).toBeGreaterThan(0) // null chances stay dashes
  })

  it('separates days beyond the first week as lower confidence', async () => {
    api.fetchForecast.mockResolvedValue(synthetic())
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))

    const outlook = await screen.findByRole('region', { name: '16-day outlook' })
    const [, nearTerm, extended] = within(outlook).getAllByRole('rowgroup')
    expect(within(nearTerm).getAllByRole('row')).toHaveLength(7)
    expect(within(extended).getByText('Days 8–16: lower confidence')).toBeInTheDocument()
    expect(within(extended).getAllByRole('row')).toHaveLength(1 + 9)
    expect(screen.getByRole('link', { name: 'Open-Meteo.com' })).toBeInTheDocument()
  })
})
