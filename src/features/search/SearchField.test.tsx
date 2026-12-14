import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SavedPlacesProvider } from '../../app/savedPlaces'
import { SelectionProvider } from '../../app/selection'
import { useSelection } from '../../app/selectionContext'
import type { Place } from '../../types/weather'

const search = vi.hoisted(() => ({ fn: vi.fn<(q: string, s?: AbortSignal) => Promise<Place[]>>() }))
vi.mock('../../services/openMeteo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/openMeteo')>()),
  searchPlaces: search.fn,
}))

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
  search.fn.mockReset()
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
})
