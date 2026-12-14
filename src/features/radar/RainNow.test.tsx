import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SavedPlacesProvider } from '../../app/savedPlaces'
import { SelectionProvider } from '../../app/selection'
import { UnitsProvider } from '../../app/units'
import type { ImageFrames } from '../../services/librewxr'

const api = vi.hoisted(() => ({
  fetchImageFrames: vi.fn<(s?: AbortSignal) => Promise<ImageFrames>>(),
}))
vi.mock('../../services/librewxr', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/librewxr')>()),
  fetchImageFrames: api.fetchImageFrames,
}))

const { WeatherServiceError } = await import('../../services/openMeteo')
const { LayersProvider, IMAGERY_REFRESH_MS } = await import('../layers/LayersProvider')
const { RadarPanel } = await import('./Radar')
const { TimelineBar } = await import('../timeline/TimelineBar')
const { LayerKey } = await import('../layers/LayerKey')

// 12:00 UTC = 14:00 in Johannesburg; the device zone is used with no place selected.
const NOW = Date.UTC(2026, 11, 14, 12, 0)
const min = (m: number) => new Date(NOW + m * 60_000)

function frames(): ImageFrames {
  return {
    rain: [
      { time: min(-30), path: '/v2/radar/1', kind: 'observed' },
      { time: min(-20), path: '/v2/radar/2', kind: 'observed' },
      { time: min(-10), path: '/v2/radar/3', kind: 'observed' },
      { time: min(0), path: '/v2/radar/4', kind: 'nowcast' },
      { time: min(10), path: '/v2/radar/5', kind: 'nowcast' },
    ],
    satellite: [{ time: min(-60), path: '/v2/satellite/1', kind: 'observed' }],
    retrievedAt: new Date(NOW),
  }
}

function setup() {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  render(
    <UnitsProvider>
      <SavedPlacesProvider>
        <SelectionProvider>
          <LayersProvider>
            <RadarPanel />
            <TimelineBar />
            <LayerKey />
          </LayersProvider>
        </SelectionProvider>
      </SavedPlacesProvider>
    </UnitsProvider>,
  )
  return user
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(NOW)
  localStorage.clear()
  api.fetchImageFrames.mockReset()
  api.fetchImageFrames.mockResolvedValue(frames())
})

afterEach(() => {
  vi.useRealTimers()
})

describe('Rain now', () => {
  it('needs no place and opens on the newest observed frame', async () => {
    const user = setup()
    await user.click(screen.getByRole('radio', { name: 'Rain now' }))
    const section = await screen.findByRole('region', { name: 'Rain now' })
    expect(within(section).getByText('Type').nextSibling).toHaveTextContent('Observed · 10 min ago')
    expect(screen.getByRole('slider', { name: 'Frame time' })).toHaveValue('2')
    const key = within(section).getByRole('list', { name: 'Rain now colour key' })
    expect(key).toHaveTextContent('mm/h')
    expect(key).not.toHaveTextContent('No data')
    expect(screen.getByRole('link', { name: 'LibreWXR' })).toHaveAttribute('href', 'https://librewxr.net/')
    // The globe key is the short, named version of the same colours.
    const short = within(screen.getByRole('group', { name: 'Layer key' })).getByRole('list', { name: 'Rain now colour key' })
    expect(within(short).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Extreme · 100 mm/h and above',
      'Very heavy · 24 to 100 mm/h',
      'Heavy · 5.6 to 24 mm/h',
      'Moderate · 1.3 to 5.6 mm/h',
      'Light · below 1.3 mm/h',
    ])
  })

  it('labels nowcast frames as nowcast, not as observed', async () => {
    const user = setup()
    await user.click(screen.getByRole('radio', { name: 'Rain now' }))
    await screen.findByRole('region', { name: 'Rain now' })
    await user.click(screen.getByRole('button', { name: 'Next frame' }))
    await user.click(screen.getByRole('button', { name: 'Next frame' }))
    expect(within(screen.getByRole('region', { name: 'Timeline' })).getByText('Nowcast · +10 min')).toBeInTheDocument()
    const section = screen.getByRole('region', { name: 'Rain now' })
    expect(within(section).getByText('Type').nextSibling).toHaveTextContent('Nowcast · +10 min')
    expect(screen.getByRole('group', { name: 'Layer key' })).toHaveTextContent('Nowcast · LibreWXR')
  })

  it('turns lightning dots off and on', async () => {
    const user = setup()
    await user.click(screen.getByRole('radio', { name: 'Rain now' }))
    const toggle = await screen.findByRole('switch', { name: 'Lightning strikes' })
    expect(toggle).toBeChecked()
    await user.click(toggle)
    expect(toggle).not.toBeChecked()
    expect(screen.queryByText(/Lightning dots are flashes/)).not.toBeInTheDocument()
  })

  it('shows the satellite layer without a rain key or lightning switch', async () => {
    const user = setup()
    await user.click(screen.getByRole('radio', { name: 'Satellite cloud' }))
    await screen.findByRole('region', { name: 'Satellite cloud' })
    expect(screen.queryByRole('switch', { name: 'Lightning strikes' })).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: /colour key/ })).not.toBeInTheDocument()
  })

  it('explains a failed load and retries', async () => {
    api.fetchImageFrames.mockRejectedValueOnce(new WeatherServiceError('network', 'Could not reach LibreWXR.'))
    const user = setup()
    await user.click(screen.getByRole('radio', { name: 'Rain now' }))
    expect(await screen.findByText('Could not reach LibreWXR.')).toBeInTheDocument()
    expect(screen.getByText('Layer data unavailable')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByRole('slider', { name: 'Frame time' })).toBeInTheDocument()
  })

  it('keeps the last frames, labelled, when a refresh fails', async () => {
    const user = setup()
    await user.click(screen.getByRole('radio', { name: 'Rain now' }))
    await screen.findByRole('slider', { name: 'Frame time' })
    api.fetchImageFrames.mockRejectedValueOnce(new WeatherServiceError('network', 'Could not reach LibreWXR.'))
    await act(async () => {
      vi.advanceTimersByTime(IMAGERY_REFRESH_MS)
    })
    expect(await screen.findByText(/Could not refresh: Could not reach LibreWXR\./)).toBeInTheDocument()
    expect(screen.getByRole('slider', { name: 'Frame time' })).toBeInTheDocument()
  })
})
