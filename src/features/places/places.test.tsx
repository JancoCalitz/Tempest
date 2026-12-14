import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { SavedPlacesProvider } from '../../app/savedPlaces'
import { PLACES_STORAGE_KEY } from '../../app/savedPlacesStorage'
import { SelectionProvider } from '../../app/selection'
import { useSelection } from '../../app/selectionContext'
import type { Place } from '../../types/weather'
import { SavedPlacesList } from './SavedPlacesList'
import { SaveToggle } from './SaveToggle'

const CAPE_TOWN: Place = { lat: -33.93, lon: 18.42, name: 'Cape Town', country: 'South Africa', origin: 'search' }
const OSLO: Place = { lat: 59.91, lon: 10.75, name: 'Oslo', country: 'Norway', origin: 'search' }

function Harness() {
  const { selected, select } = useSelection()
  return (
    <>
      <button type="button" onClick={() => select(CAPE_TOWN)}>
        pick Cape Town
      </button>
      <button type="button" onClick={() => select(OSLO)}>
        pick Oslo
      </button>
      <output data-testid="selected">{selected?.name ?? 'none'}</output>
      {selected && <SaveToggle place={selected} />}
      <SavedPlacesList />
    </>
  )
}

function setup() {
  return render(
    <SavedPlacesProvider>
      <SelectionProvider>
        <Harness />
      </SelectionProvider>
    </SavedPlacesProvider>,
  )
}

beforeEach(() => localStorage.clear())

describe('saved places', () => {
  it('saves the selected place and lists it', async () => {
    setup()
    expect(screen.getByText(/Nothing saved yet/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'pick Cape Town' }))
    const toggle = screen.getByRole('button', { name: 'Save place' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(toggle)

    expect(screen.getByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true')
    const list = screen.getByRole('list')
    expect(within(list).getByRole('button', { name: /^Cape Town/ })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByText(/1 of 12/)).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(PLACES_STORAGE_KEY)!)).toHaveLength(1)
  })

  it('selects a saved place from the list', async () => {
    localStorage.setItem(PLACES_STORAGE_KEY, JSON.stringify([CAPE_TOWN, OSLO]))
    setup()
    await userEvent.click(screen.getByRole('button', { name: /^Oslo/ }))
    expect(screen.getByTestId('selected')).toHaveTextContent('Oslo')
    expect(screen.getByRole('button', { name: 'Saved' })).toBeInTheDocument()
  })

  it('removes a place from the list or with the toggle', async () => {
    localStorage.setItem(PLACES_STORAGE_KEY, JSON.stringify([CAPE_TOWN, OSLO]))
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Remove Oslo from saved places' }))
    expect(screen.queryByRole('button', { name: /^Oslo/ })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'pick Cape Town' }))
    await userEvent.click(screen.getByRole('button', { name: 'Saved' }))
    expect(screen.getByText(/Nothing saved yet/)).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(PLACES_STORAGE_KEY)!)).toEqual([])
  })

  it('stops at the limit and says why', async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ lat: i, lon: i, name: `P${i}`, origin: 'search' }))
    localStorage.setItem(PLACES_STORAGE_KEY, JSON.stringify(many))
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick Oslo' }))
    expect(screen.getByRole('button', { name: 'Save place' })).toBeDisabled()
    expect(screen.getByText(/list full/)).toBeInTheDocument()
  })
})
