import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SavedPlacesProvider } from '../../app/savedPlaces'
import { SelectionProvider } from '../../app/selection'
import { useSelection } from '../../app/selectionContext'
import { UnitsProvider } from '../../app/units'
import type { GridField } from '../../types/weather'

const api = vi.hoisted(() => ({
  fetchGrid: vi.fn<(lat: number, lon: number, s?: AbortSignal) => Promise<GridField>>(),
}))
vi.mock('../../services/openMeteo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/openMeteo')>()),
  fetchGrid: api.fetchGrid,
}))

const { WeatherServiceError } = await import('../../services/openMeteo')
const { LayersProvider } = await import('../layers/LayersProvider')
const { RadarPanel, RadarSummary } = await import('./Radar')

const T0 = Date.UTC(2026, 11, 14, 9)

function field(): GridField {
  const cell = { lat: -34, lon: 18, west: 17.5, east: 18.5, south: -34.5, north: -33.5 }
  return {
    centre: { lat: -33, lon: 18 },
    spacing: 1,
    bounds: { west: 12.5, east: 23.5, south: -38.5, north: -27.5 },
    cells: [cell],
    times: [new Date(T0), new Date(T0 + 3_600_000)],
    values: { temperature: [[21.4], [null]], precipitation: [[0], [1.2]], cloudCover: [[80], [90]] },
    source: { provider: 'Open-Meteo', url: 'https://open-meteo.com/', retrievedAt: new Date(T0) },
  }
}

function Pick() {
  const { select } = useSelection()
  return (
    <button
      type="button"
      onClick={() =>
        select({ lat: -33.93, lon: 18.42, name: 'Cape Town', timezone: 'Africa/Johannesburg', origin: 'search' })
      }
    >
      pick
    </button>
  )
}

function setup() {
  const user = userEvent.setup()
  render(
    <UnitsProvider>
      <SavedPlacesProvider>
        <SelectionProvider>
          <LayersProvider>
            <Pick />
            <output data-testid="summary">
              <RadarSummary />
            </output>
            <RadarPanel />
          </LayersProvider>
        </SelectionProvider>
      </SavedPlacesProvider>
    </UnitsProvider>,
  )
  return user
}

beforeEach(() => {
  vi.setSystemTime(T0 + 10 * 60_000)
  localStorage.clear()
  api.fetchGrid.mockReset()
  api.fetchGrid.mockResolvedValue(field())
})

describe('RadarPanel', () => {
  it('asks for a place before loading a layer', async () => {
    const user = setup()
    await user.click(screen.getByRole('radio', { name: 'Temperature at 2 m' }))
    expect(screen.getByRole('heading', { name: 'Select a place' })).toBeInTheDocument()
    expect(api.fetchGrid).not.toHaveBeenCalled()
    expect(screen.getByTestId('summary')).toHaveTextContent('Temperature at 2 m · Model forecast')
  })

  it('shows the valid time, the value at the place, the key and the source', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'pick' }))
    await user.click(screen.getByRole('radio', { name: 'Temperature at 2 m' }))

    const section = await screen.findByRole('region', { name: 'Temperature at 2 m' })
    expect(within(section).getByText('Mon 14 Dec 11:00 GMT+2')).toBeInTheDocument()
    expect(within(section).getByText('Grid point nearest Cape Town').nextSibling).toHaveTextContent('34° S, 18° E')
    expect(within(section).getByText('Value there').nextSibling).toHaveTextContent('21 °C')
    expect(within(section).getByRole('list', { name: 'Temperature at 2 m colour key' })).toHaveTextContent(
      'No data',
    )
    const coverage = screen.getByRole('region', { name: 'Coverage and source' })
    expect(coverage).toHaveTextContent('11° × 11° box')
    expect(within(coverage).getByRole('link', { name: 'Open-Meteo.com' })).toBeInTheDocument()
    expect(screen.getByRole('slider', { name: 'Opacity' })).toBeEnabled()
  })

  it('switches layers without refetching the grid', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'pick' }))
    await user.click(screen.getByRole('radio', { name: 'Cloud cover' }))
    await screen.findByRole('region', { name: 'Cloud cover' })
    await user.click(screen.getByRole('radio', { name: 'Precipitation' }))
    const section = await screen.findByRole('region', { name: 'Precipitation' })
    expect(within(section).getByText('Value there').nextSibling).toHaveTextContent('0 mm')
    expect(api.fetchGrid).toHaveBeenCalledTimes(1)
  })

  it('explains rate limiting and offers a retry', async () => {
    api.fetchGrid.mockRejectedValueOnce(new WeatherServiceError('rate-limit', 'Open-Meteo is limiting requests.', 30))
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'pick' }))
    await user.click(screen.getByRole('radio', { name: 'Temperature at 2 m' }))
    expect(await screen.findByText(/Wait about 30 seconds/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByRole('region', { name: 'Temperature at 2 m' })).toBeInTheDocument()
  })

  it('turns the layer off', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'pick' }))
    await user.click(screen.getByRole('radio', { name: 'Temperature at 2 m' }))
    await screen.findByRole('region', { name: 'Temperature at 2 m' })
    await user.click(screen.getByRole('radio', { name: 'Off' }))
    expect(screen.queryByRole('region', { name: 'Temperature at 2 m' })).not.toBeInTheDocument()
    expect(screen.getByRole('slider', { name: 'Opacity' })).toBeDisabled()
    expect(screen.getByTestId('summary')).toHaveTextContent('No layer on')
  })
})
