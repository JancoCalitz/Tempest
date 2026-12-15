import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { SavedPlacesProvider } from '../../app/savedPlaces'
import { SelectionProvider } from '../../app/selection'
import { useSelection } from '../../app/selectionContext'
import { ExplorePanel, ExploreSummary } from './Explore'

function PickCapeTown() {
  const { select } = useSelection()
  return (
    <button type="button" onClick={() => select({ lat: -33.9249, lon: 18.4241, origin: 'globe' })}>
      pick
    </button>
  )
}

function setup() {
  render(
    <SavedPlacesProvider>
      <SelectionProvider>
        <PickCapeTown />
        <p data-testid="summary">
          <ExploreSummary />
        </p>
        <ExplorePanel />
      </SelectionProvider>
    </SavedPlacesProvider>,
  )
}

// The selected place is remembered between visits; each test starts fresh.
beforeEach(() => localStorage.clear())

describe('Explore panel selection', () => {
  it('starts empty', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'No location selected' })).toBeInTheDocument()
    expect(screen.getByTestId('summary')).toBeEmptyDOMElement()
  })

  it('shows the selected coordinates and can clear them', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'pick' }))

    expect(screen.getByRole('heading', { name: 'Selected point' })).toBeInTheDocument()
    expect(screen.getByText('33.92° S, 18.42° E')).toBeInTheDocument()
    expect(screen.getByTestId('summary')).toHaveTextContent('33.9° S, 18.4° E')

    await user.click(screen.getByRole('button', { name: 'Clear selection' }))
    expect(screen.getByRole('heading', { name: 'No location selected' })).toBeInTheDocument()
  })
})
