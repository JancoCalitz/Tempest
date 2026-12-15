import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SelectionProvider } from '../../app/selection'
import { useSelection } from '../../app/selectionContext'
import { UnitsProvider } from '../../app/units'
import type { DailyHistory, VerificationData } from '../../types/history'
import { NORMALS_STORAGE_KEY } from './normalsStorage'

const api = vi.hoisted(() => ({
  fetchDailyHistory: vi.fn<(lat: number, lon: number, start: string, end: string) => Promise<DailyHistory>>(),
  fetchVerification: vi.fn<() => Promise<VerificationData>>(),
}))
vi.mock('../../services/history', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/history')>()),
  fetchDailyHistory: api.fetchDailyHistory,
  fetchVerification: api.fetchVerification,
}))
vi.mock('../charts/Chart', () => ({ default: () => <div data-testid="chart" /> }))

const { WeatherServiceError } = await import('../../services/openMeteo')
const { InsightsWorkspace } = await import('./Insights')

const NOW = new Date('2026-12-14T10:00:00Z')

/** Every day from start to end; temperature = month + offset, 1 mm of rain a day. ERA5 stops on 8 Dec. */
function history(start: string, end: string, offset = 0): DailyHistory {
  const dates: string[] = []
  for (let d = new Date(`${start}T00:00:00Z`); d <= new Date(`${end}T00:00:00Z`); d = new Date(d.getTime() + 86_400_000)) {
    dates.push(d.toISOString().slice(0, 10))
  }
  const known = (d: string) => d <= '2026-12-08'
  return {
    grid: { lat: -34, lon: 18.5, elevation: 24 },
    timezone: 'Africa/Johannesburg',
    dates,
    temperatureMean: dates.map((d) => (known(d) ? Number(d.slice(5, 7)) + offset : null)),
    precipitation: dates.map((d) => (known(d) ? 1 : null)),
    source: { provider: 'Open-Meteo', url: 'https://open-meteo.com/', retrievedAt: NOW },
    url: `https://archive-api.open-meteo.com/v1/archive?start_date=${start}`,
  }
}

function verification(): VerificationData {
  const times = Array.from({ length: 48 }, (_, i) => new Date(Date.UTC(2026, 11, 1, i)))
  return {
    forecastGrid: { lat: -33.99, lon: 18.43, elevation: 40 },
    referenceGrid: { lat: -34, lon: 18.5, elevation: 24 },
    timezone: 'Africa/Johannesburg',
    times,
    forecasts: Array.from({ length: 7 }, (_, lead) => times.map(() => 20 + (lead + 1) * 0.5)),
    reference: times.map(() => 20),
    urls: { forecasts: 'https://previous-runs-api.open-meteo.com/f', reference: 'https://archive-api.open-meteo.com/r' },
    source: { provider: 'Open-Meteo', url: 'https://open-meteo.com/', retrievedAt: NOW },
  }
}

function Pick() {
  const { select } = useSelection()
  return (
    <button type="button" onClick={() => select({ lat: -33.92, lon: 18.42, name: 'Cape Town', country: 'South Africa', origin: 'search' })}>
      pick
    </button>
  )
}

function setup() {
  render(
    <UnitsProvider>
      <SelectionProvider>
        <Pick />
        <InsightsWorkspace />
      </SelectionProvider>
    </UnitsProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  // Recent history, or the reference period running 1 °C cooler.
  api.fetchDailyHistory.mockReset().mockImplementation(async (_lat, _lon, start, end) =>
    start === '1991-01-01' ? history('1991-01-01', '1993-12-31', -1) : history(start, end),
  )
  api.fetchVerification.mockReset().mockResolvedValue(verification())
})

afterEach(() => vi.useRealTimers())

describe('Insights', () => {
  it('asks for a place first', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'Choose a location' })).toBeInTheDocument()
    expect(api.fetchDailyHistory).not.toHaveBeenCalled()
  })

  it('shows the last 12 complete months and seasons, without loading the costly reference', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    const [start, end] = api.fetchDailyHistory.mock.calls[0].slice(2)
    expect([start, end]).toEqual(['2025-08-01', '2026-12-13'])

    expect(await screen.findByRole('img', { name: /Monthly mean temperature for 12 months/ })).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Monthly temperature and precipitation' })
    const rows = within(table).getAllByRole('row').slice(1)
    // December is incomplete (ERA5 stops on the 8th), so November is the latest month.
    expect(rows.map((r) => within(r).getByRole('rowheader').textContent)).toEqual([
      'Dec 2025', 'Jan 2026', 'Feb 2026', 'Mar 2026', 'Apr 2026', 'May 2026',
      'Jun 2026', 'Jul 2026', 'Aug 2026', 'Sep 2026', 'Oct 2026', 'Nov 2026',
    ])
    expect(screen.getByText(/latest complete month is Nov 2026/)).toBeInTheDocument()
    expect(screen.getByRole('table', { name: /complete seasons/ })).toHaveTextContent('Sep 2026 – Nov 2026')
    // Only the recent request: the 30-year reference waits for the user.
    expect(api.fetchDailyHistory).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Load 1991–2020 averages' })).toBeInTheDocument()
    // The latest month leads, with no comparison until the reference is loaded.
    expect(screen.getByText('Nov 2026:').closest('p')).toHaveTextContent(/^Nov 2026: 11\.0 °C on average, 30 mm of rain and snow\.$/)
  })

  it('loads the reference on request, shows differences, and keeps it in the browser', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Load 1991–2020 averages' }))
    expect(await screen.findByText(/Compared with the 1991–2020 average for ERA5 cell/)).toBeInTheDocument()
    expect(screen.getByText(/fewer than 30 complete years/)).toBeInTheDocument()
    expect(screen.getByText('Nov 2026:').closest('p')).toHaveTextContent('11.0 °C on average (+1.0 from the 1991–2020 average), 30 mm of rain and snow (100% of average).')

    const table = screen.getByRole('table', { name: 'Monthly temperature and precipitation' })
    const nov = within(table).getByRole('rowheader', { name: 'Nov 2026' }).closest('tr')!
    // 11 °C against a 10 °C average; 30 mm against 30 mm.
    expect(within(nov).getAllByRole('cell').map((c) => c.textContent)).toEqual(['11.0', '10.0', '+1.0', '30', '30', '100%'])
    expect(JSON.parse(localStorage.getItem(NORMALS_STORAGE_KEY)!)).toHaveProperty(['-33.92,18.42'])
  })

  it('scores archived forecasts by lead day with sample sizes and the method', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    const table = await screen.findByRole('table', { name: /Hourly 2 m temperature/ })
    const day3 = within(table).getByRole('rowheader', { name: '3 days' }).closest('tr')!
    expect(within(day3).getAllByRole('cell').map((c) => c.textContent)).toEqual(['48', '3', '1.50', '+1.50'])
    expect(screen.getByText(/positive bias means forecasts ran warm/)).toBeInTheDocument()
    expect(screen.getByText(/Compared with ERA5 reanalysis, not a thermometer/)).toHaveTextContent(/^Forecasts issued 1 day ahead missed by \d\.\d °C on average; 7 days ahead, by \d\.\d °C\./)
    expect(screen.getByText(/hour counts overstate how much evidence there is/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Forecast request' })).toHaveAttribute('href', 'https://previous-runs-api.open-meteo.com/f')
  })

  it('reports failures with a retry', async () => {
    api.fetchVerification.mockRejectedValueOnce(new WeatherServiceError('rate-limit', 'Open-Meteo is limiting requests right now.', 30))
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    expect(await screen.findByText('Open-Meteo is limiting requests right now. Wait about 30 seconds.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Try again/ }))
    expect(await screen.findByRole('table', { name: /Hourly 2 m temperature/ })).toBeInTheDocument()
  })
})
