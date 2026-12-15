import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ForecastProvider } from '../../app/forecast'
import { SavedPlacesProvider } from '../../app/savedPlaces'
import { SelectionProvider } from '../../app/selection'
import { useSelection } from '../../app/selectionContext'
import { UnitsProvider } from '../../app/units'
import type { Forecast } from '../../types/weather'
import { forecastBody } from '../../test/fixtures'

const api = vi.hoisted(() => ({ fetchForecast: vi.fn<(lat: number, lon: number, s?: AbortSignal) => Promise<Forecast>>() }))
vi.mock('../../services/openMeteo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/openMeteo')>()),
  fetchForecast: api.fetchForecast,
}))

// Cape Town is covered by SAWS; this file is about the forecast, so warnings answer "none".
vi.mock('../../services/warnings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/warnings')>()),
  fetchWarnings: vi.fn().mockResolvedValue([]),
}))

const { parseForecast, WeatherServiceError } = await import('../../services/openMeteo')
const { UnitsSettings } = await import('../settings/UnitsSettings')
const { ExplorePanel, ExploreSummary } = await import('../explore/Explore')

const forecast = parseForecast(forecastBody, new Date())

function Pick() {
  const { select } = useSelection()
  return (
    <button
      type="button"
      onClick={() => select({ lat: -33.93, lon: 18.42, name: 'Cape Town', country: 'South Africa', origin: 'search' })}
    >
      pick
    </button>
  )
}

function setup() {
  render(
    <UnitsProvider>
      <SavedPlacesProvider>
        <SelectionProvider>
          <ForecastProvider>
            <Pick />
            <output data-testid="summary">
              <ExploreSummary />
            </output>
            <ExplorePanel />
            <UnitsSettings />
          </ForecastProvider>
        </SelectionProvider>
      </SavedPlacesProvider>
    </UnitsProvider>,
  )
}

beforeEach(() => {
  api.fetchForecast.mockReset()
  localStorage.clear()
  // The fixture's first hour is 2026-12-13T22:00Z (00:00 in Cape Town).
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-13T22:30:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('current conditions', () => {
  it('loads, then shows labelled readings with attribution', async () => {
    api.fetchForecast.mockResolvedValue(forecast)
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))

    const now = screen.getByRole('region', { name: 'Now' })
    expect(await within(now).findByText((_, el) => el?.tagName === 'P' && el.textContent === '28°C')).toBeInTheDocument()
    expect(within(now).getByText('Clear sky', { selector: 'p' })).toBeInTheDocument()
    expect(within(now).getByText('Feels like 29 °C')).toBeInTheDocument()
    expect(within(now).getByText('8 km/h from NW')).toBeInTheDocument()
    expect(within(now).getByText(/not a station reading/)).toBeInTheDocument()
    expect(within(now).getByText(/Valid 10:30 local time \(GMT\+2\)/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open-Meteo.com' })).toHaveAttribute('href', 'https://open-meteo.com/')
    expect(screen.getByTestId('summary')).toHaveTextContent('Cape Town · 28 °C')
    expect(api.fetchForecast).toHaveBeenCalledOnce()
  })

  it('reformats when units change, without refetching', async () => {
    api.fetchForecast.mockResolvedValue(forecast)
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    await screen.findByText('Clear sky', { selector: 'p' })

    await userEvent.click(screen.getByRole('button', { name: 'Imperial' }))
    const now = screen.getByRole('region', { name: 'Now' })
    expect(within(now).getByText((_, el) => el?.tagName === 'P' && el.textContent === '82°F')).toBeInTheDocument()
    expect(within(now).getByText('5 mph from NW')).toBeInTheDocument()
    expect(api.fetchForecast).toHaveBeenCalledOnce()
  })

  it('shows rate limiting as an error with retry', async () => {
    api.fetchForecast.mockRejectedValueOnce(
      new WeatherServiceError('rate-limit', 'Open-Meteo is limiting requests right now. Try again shortly.', 30),
    )
    api.fetchForecast.mockResolvedValueOnce(forecast)
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Wait about 30 seconds.')
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Clear sky', { selector: 'p' })).toBeInTheDocument()
  })

  it('shows a loading state while fetching', async () => {
    api.fetchForecast.mockReturnValue(new Promise(() => {}))
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    expect(screen.getByText('Loading weather for this location').closest('[role=status]')).toHaveAttribute('aria-live', 'polite')
  })
})

describe('hourly and daily in the panel', () => {
  it('lists upcoming hours from now, keeping gaps as dashes', async () => {
    api.fetchForecast.mockResolvedValue(forecast)
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    const strip = await screen.findByRole('list', { name: 'Next 3 hours, local time' })
    const items = within(strip).getAllByRole('listitem')
    expect(items.map((li) => li.textContent)).toEqual([
      'NowClear sky17°Chance of precipitation 0%Wind 12 km/h',
      '01:00Clear sky16°Chance of precipitation —Wind 9 km/h',
      '02:00Slight rain—Chance of precipitation 5%Wind 6 km/h',
    ])
  })

  it('shows the days with low and high and links to the full forecast', async () => {
    api.fetchForecast.mockResolvedValue(forecast)
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    const days = await screen.findByRole('region', { name: 'Next 7 days' })
    const rows = within(days).getAllByRole('row').slice(1)
    const cells = rows.map((r) => [within(r).getByRole('rowheader'), ...within(r).getAllByRole('cell').slice(1)].map((c) => c.textContent))
    expect(cells).toEqual([
      ['Today', '0%', '14°', '29°'],
      ['Tomorrow', '—', '15°', '27°'],
    ])
    // The icon repeats the words, so only the words are exposed.
    expect(within(rows[0]).getByText('Overcast', { selector: 'span' })).toBeInTheDocument()
    expect(within(rows[0]).queryByRole('img')).not.toBeInTheDocument()
    expect(within(days).getByRole('link', { name: /Full forecast/ })).toHaveAttribute('href', '#/forecasts')
  })
})
