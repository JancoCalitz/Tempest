import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { LAST_PLACE_KEY, loadLastPlace } from './lastPlaceStorage'
import { SelectionProvider } from './selection'
import { useSelection } from './selectionContext'

function Probe() {
  const { selected, select, clear } = useSelection()
  return (
    <>
      <p data-testid="place">{selected?.name ?? 'none'}</p>
      <button type="button" onClick={() => select({ lat: -34.4, lon: 20.84, name: 'Witsand', origin: 'search' })}>
        pick
      </button>
      <button type="button" onClick={clear}>
        clear
      </button>
    </>
  )
}
const open = () =>
  render(
    <SelectionProvider>
      <Probe />
    </SelectionProvider>,
  )

beforeEach(() => {
  localStorage.clear()
  window.location.hash = ''
})

describe('the selected place', () => {
  it('is still selected on the next visit, until it is cleared', async () => {
    const first = open()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    first.unmount()

    const second = open()
    expect(screen.getByTestId('place')).toHaveTextContent('Witsand')
    await userEvent.click(screen.getByRole('button', { name: 'clear' }))
    second.unmount()

    open()
    expect(screen.getByTestId('place')).toHaveTextContent('none')
  })

  it.each(['not json', '{"lat":"x","lon":1}', '{"lat":95,"lon":1}', '[]'])('ignores a damaged entry: %s', (raw) => {
    localStorage.setItem(LAST_PLACE_KEY, raw)
    expect(loadLastPlace()).toBeNull()
  })

  it('opens a shared link over the last place, and uses the link only once', () => {
    localStorage.setItem(LAST_PLACE_KEY, JSON.stringify({ lat: 1, lon: 1, name: 'Elsewhere', origin: 'search' }))
    window.location.hash = '#/fishing?lat=-34.4&lon=20.84&name=Witsand'
    open()
    expect(screen.getByTestId('place')).toHaveTextContent('Witsand')
    expect(window.location.hash).toBe('#/fishing')
    expect(loadLastPlace()?.name).toBe('Witsand')
  })

  it('does not call an old device position "My location"', () => {
    localStorage.setItem(LAST_PLACE_KEY, JSON.stringify({ lat: -34.4, lon: 20.84, name: 'My location', origin: 'device' }))
    open()
    expect(screen.getByTestId('place')).toHaveTextContent('Last known location')
  })
})
