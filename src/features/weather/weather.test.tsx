import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ForecastProvider } from '../../app/forecast'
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

const { parseForecast, WeatherServiceError } = await import('../../services/openMeteo')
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
      <SelectionProvider>
        <ForecastProvider>
          <Pick />
          <output data-testid="summary">
            <ExploreSummary />
          </output>
          <ExplorePanel />
        </ForecastProvider>
      </SelectionProvider>
    </UnitsProvider>,
  )
}

beforeEach(() => {
  api.fetchForecast.mockReset()
  localStorage.clear()
})

describe('current conditions', () => {
  it('loads, then shows labelled readings with attribution', async () => {
    api.fetchForecast.mockResolvedValue(forecast)
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))

    const now = screen.getByRole('region', { name: 'Now' })
    expect(await within(now).findByText((_, el) => el?.tagName === 'P' && el.textContent === '28°C')).toBeInTheDocument()
    expect(within(now).getByText('Clear sky')).toBeInTheDocument()
    expect(within(now).getByText('Feels like 29 °C')).toBeInTheDocument()
    expect(within(now).getByText('8 km/h from NW')).toBeInTheDocument()
    expect(within(now).getByText(/not a station reading/)).toBeInTheDocument()
    expect(within(now).getByText(/Valid 10:30 local time \(GMT\+2\)/)).toBeInTheDocument()
    expect(within(now).getByRole('link', { name: 'Open-Meteo.com' })).toHaveAttribute('href', 'https://open-meteo.com/')
    expect(screen.getByTestId('summary')).toHaveTextContent('Cape Town · 28 °C')
    expect(api.fetchForecast).toHaveBeenCalledOnce()
  })

  it('reformats when units change, without refetching', async () => {
    api.fetchForecast.mockResolvedValue(forecast)
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    await screen.findByText('Clear sky')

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
    expect(await screen.findByText('Clear sky')).toBeInTheDocument()
  })

  it('shows a loading state while fetching', async () => {
    api.fetchForecast.mockReturnValue(new Promise(() => {}))
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    expect(screen.getByText('Loading weather for this location').closest('[role=status]')).toHaveAttribute('aria-live', 'polite')
  })
})
