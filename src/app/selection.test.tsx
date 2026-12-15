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

beforeEach(() => localStorage.clear())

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
})
