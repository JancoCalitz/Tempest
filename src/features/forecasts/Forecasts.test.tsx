import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ForecastProvider } from '../../app/forecast'
import { SavedPlacesProvider } from '../../app/savedPlaces'
import { SelectionProvider } from '../../app/selection'
import { useSelection } from '../../app/selectionContext'
import type { Forecast } from '../../types/weather'
import { SYNTHETIC_START, syntheticForecast } from '../../test/fixtures'

const api = vi.hoisted(() => ({ fetchForecast: vi.fn<() => Promise<Forecast>>() }))
vi.mock('../../services/openMeteo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/openMeteo')>()),
  fetchForecast: api.fetchForecast,
}))

// jsdom has no layout engine for ECharts; the chart options are tested in forecastCharts.test.ts.
vi.mock('../charts/Chart', () => ({ default: () => <div data-testid="chart" /> }))

const { ForecastsWorkspace } = await import('./Forecasts')

const START = SYNTHETIC_START
const H = 3_600_000
const synthetic = () => syntheticForecast()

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
    <SavedPlacesProvider>
      <SelectionProvider>
        <ForecastProvider>
          <Pick />
          <ForecastsWorkspace />
        </ForecastProvider>
      </SelectionProvider>
    </SavedPlacesProvider>,
  )
}

beforeEach(() => {
  api.fetchForecast.mockReset()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(START + 9.5 * H))
})

afterEach(() => vi.useRealTimers())

describe('Forecasts page', () => {
  it('details the current hour, including derived variables', async () => {
    api.fetchForecast.mockResolvedValue(synthetic())
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    const now = await screen.findByRole('region', { name: 'Now in detail' })
    const value = (label: string) => within(now).getByText(label).nextElementSibling?.textContent
    expect(value('Dew point')).toBe('6 °C')
    expect(value('Visibility')).toBe('Over 10 km')
    expect(value('UV index now')).toBe('2 · Low')
    expect(value('Daylight')).toBe('12 h')
    expect(value('Wind')).toBe('12 km/h from W')
  })

  it('keeps model signals apart from official warnings, with their rules', async () => {
    api.fetchForecast.mockResolvedValue(synthetic())
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    const warnings = await screen.findByRole('region', { name: 'Official warnings' })
    // London: no connected official feed, said as such.
    expect(within(warnings).getByText('No official warning feed is connected for this location.')).toBeInTheDocument()

    const signals = screen.getByRole('region', { name: /Model signals not warnings/ })
    expect(within(signals).getByText(/These are not warnings/)).toBeInTheDocument()
    expect(within(signals).getByRole('heading', { name: 'Gale-force wind' })).toBeInTheDocument()
    expect(within(signals).getAllByText(/No hours meet this rule in the next 72 hours/)).toHaveLength(3)
    expect(within(signals).getByText(/There is no hail indicator/)).toBeInTheDocument()
  })

  it('charts one hourly variable at a time, with a text alternative', async () => {
    api.fetchForecast.mockResolvedValue(synthetic())
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    const hours = await screen.findByRole('region', { name: 'Hourly, next 7 days' })

    expect(within(hours).getByRole('radio', { name: 'Temperature' })).toBeChecked()
    expect(within(hours).getByRole('img', { name: /Hourly temperature for the next 7 days, from 10 to 22 °C/ })).toBeInTheDocument()
    expect(within(hours).getByText('Feels like')).toBeInTheDocument()

    await userEvent.click(within(hours).getByRole('radio', { name: 'Precipitation' }))
    expect(within(hours).getByRole('img', { name: /chance of precipitation/ })).toBeInTheDocument()
    expect(within(hours).getByRole('img', { name: /Hourly precipitation for the next 7 days/ })).toBeInTheDocument()
  })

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

    const hours = screen.getByRole('region', { name: 'Hourly, next 7 days' })
    expect(within(hours).getByText('Table: next 48 hours')).toBeInTheDocument()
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
