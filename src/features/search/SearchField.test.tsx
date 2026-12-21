import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SavedPlacesProvider } from '../../app/savedPlaces'
import { SelectionProvider } from '../../app/selection'
import { useSelection } from '../../app/selectionContext'
import type { AddressResults } from '../../services/photon'
import type { Place } from '../../types/weather'

const search = vi.hoisted(() => ({ fn: vi.fn<(q: string, s?: AbortSignal) => Promise<Place[]>>() }))
vi.mock('../../services/openMeteo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/openMeteo')>()),
  searchPlaces: search.fn,
}))

const photon = vi.hoisted(() => ({ fn: vi.fn<() => Promise<AddressResults>>() }))
vi.mock('../../services/photon', () => ({ searchAddresses: photon.fn }))

const { SearchField } = await import('./SearchField')
const { WeatherServiceError } = await import('../../services/openMeteo')

const capeTown: Place = {
  lat: -33.92584,
  lon: 18.42322,
  name: 'Cape Town',
  region: 'Western Cape',
  country: 'South Africa',
  origin: 'search',
}
const capeTownshend: Place = { lat: -22.2, lon: 150.5, name: 'Cape Townshend', region: 'Queensland', country: 'Australia', origin: 'search' }

function SelectedName() {
  const { selected } = useSelection()
  return <output data-testid="selected">{selected?.name ?? ''}</output>
}

function setup(onChosen = vi.fn()) {
  render(
    <SavedPlacesProvider>
      <SelectionProvider>
        <SearchField onChosen={onChosen} />
        <SelectedName />
      </SelectionProvider>
    </SavedPlacesProvider>,
  )
  return { input: screen.getByRole('combobox', { name: 'Search places' }), onChosen }
}

beforeEach(() => {
  localStorage.clear()
  search.fn.mockReset()
  photon.fn.mockReset().mockResolvedValue({ places: [], missingNumber: null })
})

describe('SearchField', () => {
  it('debounces typing into a single request and lists results', async () => {
    search.fn.mockResolvedValue([capeTown, capeTownshend])
    const { input } = setup()
    await userEvent.type(input, 'Cape Town')

    const options = await screen.findAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual([
      'Cape TownWestern Cape, South Africa',
      'Cape TownshendQueensland, Australia',
    ])
    expect(search.fn).toHaveBeenCalledOnce()
    expect(search.fn.mock.calls[0][0]).toBe('Cape Town')
    expect(input).toHaveAttribute('aria-expanded', 'true')
  })

  it('chooses with the keyboard and reports the choice', async () => {
    search.fn.mockResolvedValue([capeTown, capeTownshend])
    const { input, onChosen } = setup()
    await userEvent.type(input, 'Cape')
    await screen.findAllByRole('option')

    await userEvent.keyboard('{ArrowDown}{ArrowDown}')
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true')
    expect(input).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option')[1].id)

    await userEvent.keyboard('{Enter}')
    expect(screen.getByTestId('selected')).toHaveTextContent('Cape Townshend')
    expect(onChosen).toHaveBeenCalledWith(capeTownshend)
    expect(input).toHaveValue('Cape Townshend')
    expect(input).toHaveAttribute('aria-expanded', 'false')
  })

  it('chooses with the mouse', async () => {
    search.fn.mockResolvedValue([capeTown])
    setup()
    await userEvent.type(screen.getByRole('combobox'), 'Cape')
    await userEvent.click(await screen.findByRole('option', { name: /Cape Town/ }))
    expect(screen.getByTestId('selected')).toHaveTextContent('Cape Town')
  })

  it('adds suburbs and streets, credits them, and says when a house number is missing', async () => {
    const street: Place = { lat: -33.9, lon: 18.39, name: 'Main Road', region: 'Sea Point, Cape Town', country: 'South Africa', detail: 'address', origin: 'search' }
    search.fn.mockResolvedValue([])
    photon.fn.mockResolvedValue({ places: [street], missingNumber: '12' })
    const { input, onChosen } = setup()
    await userEvent.type(input, '12 Main Road, Sea Point')
    const option = await screen.findByRole('option', { name: /Main Road/ })
    expect(option).toHaveTextContent('Sea Point, Cape Town, South Africa')
    expect(screen.getByText('Number 12 is not on the map, so this is the street.')).toBeInTheDocument()
    expect(screen.getByText(/© OpenStreetMap contributors/)).toBeInTheDocument()
    await userEvent.click(option)
    expect(onChosen).toHaveBeenCalledWith(street)
  })

  it('shows towns at once and adds streets below when they arrive', async () => {
    let arrive: (found: AddressResults) => void = vi.fn()
    search.fn.mockResolvedValue([capeTown])
    photon.fn.mockReturnValue(new Promise((resolve) => (arrive = resolve)))
    const { input } = setup()
    await userEvent.type(input, 'Cape')
    expect(await screen.findAllByRole('option')).toHaveLength(1)
    expect(screen.getByText('Looking for streets and suburbs…')).toBeInTheDocument()
    arrive({ places: [{ lat: -33.9, lon: 18.4, name: 'Cape Road', origin: 'search', detail: 'address' }], missingNumber: null })
    expect(await screen.findByRole('option', { name: /Cape Road/ })).toBeInTheDocument()
    expect(screen.getAllByRole('option')[0]).toHaveTextContent('Cape Town')
    expect(screen.queryByText('Looking for streets and suburbs…')).not.toBeInTheDocument()
  })

  it('still finds towns when the street search is down, and says so', async () => {
    search.fn.mockResolvedValue([capeTown])
    photon.fn.mockRejectedValue(new Error('down'))
    const { input } = setup()
    await userEvent.type(input, 'Cape')
    expect(await screen.findByRole('option', { name: /Cape Town/ })).toBeInTheDocument()
    expect(screen.getByText(/Only towns were searched/)).toBeInTheDocument()
    expect(screen.queryByText(/OpenStreetMap/)).not.toBeInTheDocument()
  })

  it('says when nothing matches', async () => {
    search.fn.mockResolvedValue([])
    setup()
    await userEvent.type(screen.getByRole('combobox'), 'zzqxqzz')
    expect(await screen.findByText('No places match “zzqxqzz”.')).toBeInTheDocument()
  })

  it('shows provider errors and retries on request', async () => {
    search.fn.mockRejectedValueOnce(new WeatherServiceError('network', 'Could not reach Open-Meteo. Check your connection.'))
    search.fn.mockResolvedValueOnce([capeTown])
    setup()
    await userEvent.type(screen.getByRole('combobox'), 'Cape')

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach Open-Meteo')
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('option', { name: /Cape Town/ })).toBeInTheDocument()
    expect(search.fn).toHaveBeenCalledTimes(2)
  })

  it('does not search for a single character', async () => {
    setup()
    await userEvent.type(screen.getByRole('combobox'), 'C')
    await new Promise((r) => setTimeout(r, 400))
    expect(search.fn).not.toHaveBeenCalled()
  })

  it('Escape closes the list, then clears the field', async () => {
    search.fn.mockResolvedValue([capeTown])
    const { input } = setup()
    await userEvent.type(input, 'Cape')
    await screen.findAllByRole('option')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(input).toHaveAttribute('aria-expanded', 'false'))
    await userEvent.keyboard('{Escape}')
    expect(input).toHaveValue('')
  })

  it('offers the saved places before anything is typed, without searching', async () => {
    localStorage.setItem('tempest.places.v1', JSON.stringify([capeTown]))
    const { input } = setup()
    await userEvent.click(input)
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      expect.stringMatching(/^Use my location/),
      'Cape TownSaved · Western Cape, South Africa',
    ])
    // Enter alone must not trigger a shortcut.
    await userEvent.keyboard('{Enter}')
    expect(screen.getByTestId('selected')).toHaveTextContent('')
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(screen.getByTestId('selected')).toHaveTextContent('Cape Town')
    expect(input).toHaveValue('Cape Town')
    expect(search.fn).not.toHaveBeenCalled()
  })
})

describe('Use my location', () => {
  const geo = { getCurrentPosition: vi.fn() }
  beforeEach(() => {
    geo.getCurrentPosition.mockReset()
    Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true })
  })

  it('asks only when chosen, and rounds the position', async () => {
    geo.getCurrentPosition.mockImplementation((ok: PositionCallback) =>
      ok({ coords: { latitude: -34.395771, longitude: 20.838529 } } as GeolocationPosition),
    )
    const { input, onChosen } = setup()
    await userEvent.click(input)
    expect(geo.getCurrentPosition).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('option', { name: /Use my location/ }))
    expect(onChosen).toHaveBeenCalledWith({ lat: -34.4, lon: 20.84, name: 'My location', origin: 'device' })
    expect(screen.getByTestId('selected')).toHaveTextContent('My location')
  })

  it('explains a refusal and leaves the search usable', async () => {
    geo.getCurrentPosition.mockImplementation((_: PositionCallback, fail: PositionErrorCallback) =>
      fail({ code: 1 } as GeolocationPositionError),
    )
    const { input } = setup()
    await userEvent.click(input)
    await userEvent.click(screen.getByRole('option', { name: /Use my location/ }))
    expect(screen.getByRole('alert')).toHaveTextContent('Location access is blocked for this site')
    expect(input).toBeEnabled()
  })
})
