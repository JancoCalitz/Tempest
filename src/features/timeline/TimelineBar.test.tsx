import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SavedPlacesProvider } from '../../app/savedPlaces'
import { SelectionProvider } from '../../app/selection'
import { useSelection } from '../../app/selectionContext'
import { UnitsProvider } from '../../app/units'
import type { GridField } from '../../types/weather'
import { useLayers } from '../layers/layersContext'

const api = vi.hoisted(() => ({
  fetchGrid: vi.fn<(lat: number, lon: number, s?: AbortSignal) => Promise<GridField>>(),
}))
vi.mock('../../services/openMeteo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/openMeteo')>()),
  fetchGrid: api.fetchGrid,
}))

const { LayersProvider } = await import('../layers/LayersProvider')
const { TimelineBar } = await import('./TimelineBar')

const T0 = Date.UTC(2026, 11, 14, 21) // 23:00 in Johannesburg, so the range crosses midnight
const HOURS = 4

function field(): GridField {
  const times = Array.from({ length: HOURS }, (_, h) => new Date(T0 + h * 3_600_000))
  const values = times.map(() => [20])
  return {
    centre: { lat: -33, lon: 18 },
    spacing: 1,
    bounds: { west: 17.5, east: 18.5, south: -33.5, north: -32.5 },
    cells: [{ lat: -33, lon: 18, west: 17.5, east: 18.5, south: -33.5, north: -32.5 }],
    times,
    values: { temperature: values, precipitation: values, cloudCover: values },
    source: { provider: 'Open-Meteo', url: 'https://open-meteo.com/', retrievedAt: new Date(T0) },
  }
}

function Controls() {
  const { select } = useSelection()
  const { setActive } = useLayers()
  return (
    <>
      <button
        type="button"
        onClick={() => select({ lat: -33.9, lon: 18.4, timezone: 'Africa/Johannesburg', origin: 'search' })}
      >
        pick
      </button>
      <button type="button" onClick={() => setActive('temperature')}>
        layer on
      </button>
    </>
  )
}

function setup() {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  render(
    <UnitsProvider>
      <SavedPlacesProvider>
        <SelectionProvider>
          <LayersProvider>
            <Controls />
            <TimelineBar />
          </LayersProvider>
        </SelectionProvider>
      </SavedPlacesProvider>
    </UnitsProvider>,
  )
  return user
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(T0 + 20 * 60_000)
  localStorage.clear()
  api.fetchGrid.mockReset()
  api.fetchGrid.mockResolvedValue(field())
})

afterEach(() => {
  vi.useRealTimers()
})

describe('TimelineBar', () => {
  it('is disabled and says why until a layer is on', async () => {
    const user = setup()
    expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled()
    expect(screen.getByText(/No layer on/)).toBeInTheDocument()
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'layer on' }))
    expect(screen.getByText('Select a place to load the layer')).toBeInTheDocument()
    expect(api.fetchGrid).not.toHaveBeenCalled()
  })

  it('steps through valid times in the place’s timezone', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'pick' }))
    await user.click(screen.getByRole('button', { name: 'layer on' }))

    const slider = await screen.findByRole('slider', { name: 'Valid time' })
    expect(slider).toHaveAttribute('aria-valuetext', 'Mon 14 Dec 23:00 GMT+2')
    expect(screen.getByText('Model forecast · Now')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous hour' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Next hour' }))
    expect(slider).toHaveAttribute('aria-valuetext', 'Tue 15 Dec 00:00 GMT+2')
    expect(screen.getByText('Model forecast · +1 h')).toBeInTheDocument()
    // Local midnight is marked on the track.
    expect(screen.getByText('Tue')).toBeInTheDocument()
  })

  it('plays forward and stops at the last valid time', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'pick' }))
    await user.click(screen.getByRole('button', { name: 'layer on' }))
    const slider = await screen.findByRole('slider', { name: 'Valid time' })

    await user.click(screen.getByRole('button', { name: 'Play' }))
    expect(screen.getByRole('button', { name: 'Pause' })).toBeEnabled()
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(slider).toHaveValue('1')

    await act(async () => {
      vi.advanceTimersByTime(5000)
    })
    expect(slider).toHaveValue(String(HOURS - 1))
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
  })

  it('plays faster at a higher speed', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'pick' }))
    await user.click(screen.getByRole('button', { name: 'layer on' }))
    const slider = await screen.findByRole('slider', { name: 'Valid time' })

    await user.selectOptions(screen.getByRole('combobox', { name: 'Playback speed' }), '4')
    await user.click(screen.getByRole('button', { name: 'Play' }))
    await act(async () => {
      vi.advanceTimersByTime(500)
    })
    expect(slider).toHaveValue('2')
  })

  it('reports a failed grid load', async () => {
    api.fetchGrid.mockRejectedValue(new Error('boom'))
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'pick' }))
    await user.click(screen.getByRole('button', { name: 'layer on' }))
    expect(await screen.findByText('Layer data unavailable')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled()
  })
})
