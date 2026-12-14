import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SavedPlacesProvider } from '../../app/savedPlaces'
import { PLACES_STORAGE_KEY } from '../../app/savedPlacesStorage'
import { UnitsProvider } from '../../app/units'
import type { Forecast } from '../../types/weather'
import { syntheticForecast } from '../../test/fixtures'

const api = vi.hoisted(() => ({ fetchForecast: vi.fn<(lat: number, lon: number, s?: AbortSignal) => Promise<Forecast>>() }))
vi.mock('../../services/openMeteo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/openMeteo')>()),
  fetchForecast: api.fetchForecast,
}))
vi.mock('../charts/Chart', () => ({ default: () => <div data-testid="chart" /> }))

const { WeatherServiceError } = await import('../../services/openMeteo')
const { CompareView } = await import('./Compare')

const PLACES = [
  { lat: 38.72, lon: -9.14, name: 'Lisbon', country: 'Portugal', origin: 'search' },
  { lat: 69.65, lon: 18.96, name: 'Tromsø', country: 'Norway', origin: 'search' },
  { lat: -33.93, lon: 18.42, name: 'Cape Town', country: 'South Africa', origin: 'search' },
  { lat: 35.68, lon: 139.69, name: 'Tokyo', country: 'Japan', origin: 'search' },
]

function setup() {
  render(
    <UnitsProvider>
      <SavedPlacesProvider>
        <CompareView />
      </SavedPlacesProvider>
    </UnitsProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  api.fetchForecast.mockReset()
  // Each place gets a distinct high: its latitude, rounded.
  api.fetchForecast.mockImplementation(async (lat) =>
    syntheticForecast({ daily: syntheticForecast().daily.map((d) => ({ ...d, temperatureMax: Math.round(lat) })) }),
  )
})

describe('CompareView', () => {
  it('explains what is needed with fewer than two saved places', () => {
    localStorage.setItem(PLACES_STORAGE_KEY, JSON.stringify(PLACES.slice(0, 1)))
    setup()
    expect(screen.getByRole('heading', { name: 'Save two places to compare' })).toBeInTheDocument()
    expect(screen.getByText('Saved so far: Lisbon.')).toBeInTheDocument()
  })

  it('compares the first three saved places by default, as a chart and a table', async () => {
    localStorage.setItem(PLACES_STORAGE_KEY, JSON.stringify(PLACES))
    setup()
    const picker = screen.getByRole('group', { name: /Places to compare/ })
    expect(within(picker).getByRole('checkbox', { name: /Lisbon/ })).toBeChecked()
    expect(within(picker).getByRole('checkbox', { name: /Cape Town/ })).toBeChecked()
    // The fourth is unavailable until one is unticked: three is the colour-safe limit.
    expect(within(picker).getByRole('checkbox', { name: /Tokyo/ })).toBeDisabled()

    expect(await screen.findByRole('img', { name: /Daily high over the next 7 days for 3 places: Lisbon 39 to 39 °C/ })).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Daily high, by place and day' })
    const rows = within(table).getAllByRole('row')
    expect(rows.map((r) => within(r).queryByRole('rowheader')?.textContent).filter(Boolean)).toEqual([
      'Lisbon',
      'Tromsø',
      'Cape Town',
    ])
    expect(within(rows[3]).getAllByRole('cell')[0]).toHaveTextContent('-34 °C')
    expect(api.fetchForecast).toHaveBeenCalledTimes(3)
  })

  it('swaps places and variables', async () => {
    localStorage.setItem(PLACES_STORAGE_KEY, JSON.stringify(PLACES))
    setup()
    await screen.findByRole('table')
    await userEvent.click(screen.getByRole('checkbox', { name: /Tromsø/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Tokyo/ }))
    expect(await screen.findByRole('rowheader', { name: 'Tokyo' })).toBeInTheDocument()
    expect(screen.queryByRole('rowheader', { name: 'Tromsø' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('radio', { name: 'Precipitation' }))
    expect(screen.getByRole('table', { name: 'Daily precipitation total, by place and day' })).toBeInTheDocument()
  })

  it('asks for a second place when only one is ticked', async () => {
    localStorage.setItem(PLACES_STORAGE_KEY, JSON.stringify(PLACES.slice(0, 2)))
    setup()
    await screen.findByRole('table')
    await userEvent.click(screen.getByRole('checkbox', { name: /Tromsø/ }))
    expect(screen.getByText('Choose at least two places.')).toBeInTheDocument()
  })

  it('names a place whose forecast failed and offers a retry', async () => {
    localStorage.setItem(PLACES_STORAGE_KEY, JSON.stringify(PLACES.slice(0, 2)))
    api.fetchForecast.mockImplementation(async (lat) => {
      if (lat > 60) throw new WeatherServiceError('network', 'Could not reach Open-Meteo. Check your connection.')
      return syntheticForecast()
    })
    setup()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No forecast for Tromsø. Could not reach Open-Meteo.')
    expect(screen.getByText('Unavailable')).toBeInTheDocument()

    api.fetchForecast.mockImplementation(async () => syntheticForecast())
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('rowheader', { name: 'Tromsø' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
