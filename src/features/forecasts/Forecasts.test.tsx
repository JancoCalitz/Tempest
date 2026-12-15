import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ForecastProvider } from '../../app/forecast'
import { SavedPlacesProvider } from '../../app/savedPlaces'
import { SelectionProvider } from '../../app/selection'
import { useSelection } from '../../app/selectionContext'
import type { Forecast, HailForecast } from '../../types/weather'
import { SYNTHETIC_START, syntheticForecast } from '../../test/fixtures'

const api = vi.hoisted(() => ({
  fetchForecast: vi.fn<() => Promise<Forecast>>(),
  fetchHail: vi.fn<() => Promise<HailForecast>>(),
}))
vi.mock('../../services/openMeteo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/openMeteo')>()),
  fetchForecast: api.fetchForecast,
  fetchHail: api.fetchHail,
}))

// jsdom has no layout engine for ECharts; the chart options are tested in forecastCharts.test.ts.
vi.mock('../charts/Chart', () => ({ default: () => <div data-testid="chart" /> }))

const { ForecastsWorkspace } = await import('./Forecasts')

const START = SYNTHETIC_START
const H = 3_600_000
const synthetic = () => syntheticForecast()

/** 72 hours of hail index: low, with one favourable hour the next afternoon. */
function hail(): HailForecast {
  const times = Array.from({ length: 72 }, (_, i) => new Date(START + i * H))
  const at = (ship: number) => ({ ship, cape: 1800, mixingRatio: 12, lapseRate: 7.1, temp500: -12, shear: 18, freezingLevel: 3900 })
  return {
    times,
    estimates: times.map((_, i) => (i === 38 ? at(1.6) : i === 70 ? null : at(0.2))),
    source: { provider: 'Open-Meteo', url: 'https://open-meteo.com/', retrievedAt: new Date(START) },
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
  api.fetchHail.mockReset()
  api.fetchHail.mockResolvedValue(hail())
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(START + 9.5 * H))
})

afterEach(() => vi.useRealTimers())

// The selected place is remembered between visits; each test starts fresh.
beforeEach(() => localStorage.clear())

describe('Forecasts page', () => {
  it('details the current hour, including derived variables', async () => {
    api.fetchForecast.mockResolvedValue(synthetic())
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    const now = await screen.findByRole('region', { name: 'Now' })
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
    expect(within(signals).getByText(/The hail risk section below/)).toBeInTheDocument()
  })

  it('rates the hail environment by hour, in words as well as numbers', async () => {
    api.fetchForecast.mockResolvedValue(synthetic())
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    const hailRegion = await screen.findByRole('region', { name: /Hail risk model-derived index/ })
    expect((await within(hailRegion).findAllByText('1.6')).length).toBe(2)
    expect(within(hailRegion).getByText(/not a forecast that storms or hail will happen/)).toBeInTheDocument()
    const days = within(hailRegion).getByRole('list', { name: 'Highest hail index per day' })
    expect(within(days).getAllByText('Favourable')).toHaveLength(1)
    expect(within(days).getAllByText('Not favourable').length).toBeGreaterThan(0)
    // The missing hour is counted, not read as zero.
    expect(within(hailRegion).getByText(/hours have no value because an ingredient was missing/)).toBeInTheDocument()
    expect(within(hailRegion).getByText('Open-Meteo.com')).toBeInTheDocument()
  })

  it('offers a retry when the hail index fails', async () => {
    api.fetchForecast.mockResolvedValue(synthetic())
    api.fetchHail.mockRejectedValueOnce(new Error('down'))
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    const hailRegion = await screen.findByRole('region', { name: /Hail risk model-derived index/ })
    await userEvent.click(await within(hailRegion).findByRole('button', { name: 'Try again' }))
    expect((await within(hailRegion).findAllByText('1.6')).length).toBe(2)
  })

  it('charts one hourly variable at a time, with a text alternative', async () => {
    api.fetchForecast.mockResolvedValue(synthetic())
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    const hours = await screen.findByRole('region', { name: 'Hourly charts, next 7 days' })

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

  it('shows the next 48 hours across, grouped by local day', async () => {
    api.fetchForecast.mockResolvedValue(synthetic())
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))

    expect(await screen.findByRole('heading', { name: 'London' })).toBeInTheDocument()
    expect(screen.getByText('England, United Kingdom · local time 09:30 (GMT)')).toBeInTheDocument()

    const grid = screen.getByRole('region', { name: 'Next 48 hours' })
    const days = within(grid).getAllByRole('columnheader').filter((th) => th.getAttribute('scope') === 'colgroup')
    expect(days.map((d) => d.textContent)).toEqual(['Today', 'Tomorrow', 'Wed 16 Dec'])
    const hourHeads = () => within(grid).getAllByRole('columnheader').filter((th) => th.getAttribute('scope') === 'col')
    // 3 h columns by default: 09:00 today onwards, on the hours divisible by three.
    expect(hourHeads()).toHaveLength(16)
    expect(within(grid).getByText('total to next column')).toBeInTheDocument()
    await userEvent.click(within(grid).getByRole('radio', { name: '1 h' }))
    expect(hourHeads()).toHaveLength(48)
    expect(within(grid).getAllByText('—').length).toBeGreaterThan(0) // null chances stay dashes
  })

  it('separates days beyond the first week as lower confidence', async () => {
    api.fetchForecast.mockResolvedValue(synthetic())
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))

    const outlook = await screen.findByRole('region', { name: '16-day outlook' })
    expect(within(within(outlook).getByRole('list', { name: 'Day by day' })).getAllByRole('listitem')).toHaveLength(7)
    expect(within(within(outlook).getByRole('list', { name: 'Days with lower confidence' })).getAllByRole('listitem')).toHaveLength(9)
    const [, nearTerm, extended] = within(outlook).getAllByRole('rowgroup')
    expect(within(nearTerm).getAllByRole('row')).toHaveLength(7)
    expect(within(extended).getByText('Days 8–16: lower confidence')).toBeInTheDocument()
    expect(within(extended).getAllByRole('row')).toHaveLength(1 + 9)
    // Attribution with the forecast, and again with the hail index.
    expect(screen.getAllByRole('link', { name: 'Open-Meteo.com' }).length).toBeGreaterThanOrEqual(2)
  })

  describe('on a phone', () => {
    beforeEach(() => {
      vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
    })
    afterEach(() => vi.unstubAllGlobals())

    it('starts with charts and technical detail closed, and opens them on request', async () => {
      api.fetchForecast.mockResolvedValue(synthetic())
      setup()
      await userEvent.click(screen.getByRole('button', { name: 'pick' }))
      const hailCard = await screen.findByRole('region', { name: /Hail risk/ })
      expect(api.fetchHail).not.toHaveBeenCalled()
      expect(screen.queryAllByTestId('chart')).toHaveLength(0)
      const toggle = within(hailCard).getByRole('button', { name: /Hail risk/ })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await userEvent.click(toggle)
      expect(api.fetchHail).toHaveBeenCalledOnce()
      expect(toggle).toHaveAttribute('aria-expanded', 'true')
    })

    it('never closes the model signals when a rule is met', async () => {
      const f = synthetic()
      api.fetchForecast.mockResolvedValue({ ...f, hourly: f.hourly.map((h) => ({ ...h, windSpeed: 80 })) })
      setup()
      await userEvent.click(screen.getByRole('button', { name: 'pick' }))
      const signals = await screen.findByRole('region', { name: /Model signals/ })
      expect(within(signals).getByRole('heading', { name: 'Gale-force wind' })).toBeInTheDocument()
    })
  })
})
