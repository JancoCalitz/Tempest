import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ForecastProvider } from '../../app/forecast'
import { SelectionProvider } from '../../app/selection'
import { useSelection } from '../../app/selectionContext'
import type { Forecast } from '../../types/weather'
import { SYNTHETIC_START, syntheticForecast } from '../../test/fixtures'

const api = vi.hoisted(() => ({ fetchForecast: vi.fn<() => Promise<Forecast>>() }))
vi.mock('../../services/openMeteo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/openMeteo')>()),
  fetchForecast: api.fetchForecast,
}))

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
