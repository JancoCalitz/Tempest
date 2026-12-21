import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SavedPlacesProvider } from '../../app/savedPlaces'
import { SelectionProvider } from '../../app/selection'
import { UnitsProvider } from '../../app/units'
import type { SawsCopy } from '../../services/warnings'

const api = vi.hoisted(() => ({ fetchSawsCopy: vi.fn<(s?: AbortSignal) => Promise<SawsCopy>>() }))
vi.mock('../../services/warnings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/warnings')>()),
  fetchSawsCopy: api.fetchSawsCopy,
}))

const { WeatherServiceError } = await import('../../services/openMeteo')
const { LayersProvider } = await import('../layers/LayersProvider')
const { WarningAreas } = await import('./WarningAreas')

const copy: SawsCopy = {
  retrievedAt: new Date(Date.now() - 10 * 60_000),
  via: 'copy' as const,
  missing: [],
  alerts: [
    {
      id: 'a',
      event: 'Severe Thunderstorms',
      headline: null,
      level: 'Warning Level 5',
      severity: 'Moderate',
      urgency: null,
      certainty: null,
      msgType: 'Update',
      sent: null,
      onset: null,
      expires: new Date(Date.now() + 3_600_000),
      description: null,
      instruction: null,
      areas: ['City of Tshwane'],
      polygons: [[[28, -26], [28.5, -26], [28.5, -25.5], [28, -26]]],
    },
  ],
}

function setup() {
  const user = userEvent.setup()
  render(
    <UnitsProvider>
      <SavedPlacesProvider>
        <SelectionProvider>
          <LayersProvider>
            <WarningAreas />
          </LayersProvider>
        </SelectionProvider>
      </SavedPlacesProvider>
    </UnitsProvider>,
  )
  return user
}

beforeEach(() => {
  api.fetchSawsCopy.mockReset()
  api.fetchSawsCopy.mockResolvedValue(copy)
})

// The selected place is remembered between visits; each test starts fresh.
beforeEach(() => localStorage.clear())

describe('WarningAreas', () => {
  it('loads nothing until switched on', () => {
    setup()
    expect(screen.getByRole('switch', { name: 'SAWS warning areas' })).not.toBeChecked()
    expect(api.fetchSawsCopy).not.toHaveBeenCalled()
  })

  it('lists the warnings in force with SAWS’s own level and when SAWS was read', async () => {
    const user = setup()
    await user.click(screen.getByRole('switch', { name: 'SAWS warning areas' }))
    expect(await screen.findByText('Severe Thunderstorms · Warning Level 5')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'SAWS warning areas' })).toHaveAccessibleDescription('1 in force')
    expect(screen.getByText(/SAWS read 10 min ago/)).toBeInTheDocument()
  })

  it('says which warnings are missing from the map', async () => {
    const missing = [{ event: 'Damaging Winds', region: null, published: new Date(), link: 'a', reason: 'unread' as const }]
    api.fetchSawsCopy.mockResolvedValue({ ...copy, missing })
    const user = setup()
    await user.click(screen.getByRole('switch', { name: 'SAWS warning areas' }))
    expect(await screen.findByText('Severe Thunderstorms · Warning Level 5')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'SAWS warning areas' })).toHaveAccessibleDescription('1 in force, 1 missing')
    expect(screen.getByText(/Damaging Winds, issued .*: could not be read just now/)).toBeInTheDocument()
  })

  it('says when the copy cannot be used, and retries', async () => {
    api.fetchSawsCopy.mockRejectedValueOnce(
      new WeatherServiceError('provider', 'Tempest’s copy of the SAWS warnings is 3 hours old, so it may be missing new warnings.'),
    )
    const user = setup()
    await user.click(screen.getByRole('switch', { name: 'SAWS warning areas' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('3 hours old')
    expect(screen.getByRole('link', { name: 'South African Weather Service' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Severe Thunderstorms · Warning Level 5')).toBeInTheDocument()
  })
})
