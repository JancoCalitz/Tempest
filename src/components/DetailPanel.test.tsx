import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { DetailPanel } from './DetailPanel'

describe('DetailPanel', () => {
  it('docks as a labelled complementary region on desktop', () => {
    render(
      <DetailPanel layout="desktop" title="Selected location">
        <p>Body</p>
      </DetailPanel>,
    )
    expect(screen.getByRole('complementary', { name: 'Selected location' })).toBeVisible()
    expect(screen.getByText('Body')).toBeInTheDocument()
  })

  it('opens and closes the tablet drawer, including with Escape', async () => {
    const user = userEvent.setup()
    render(
      <DetailPanel layout="tablet" title="Selected location">
        <p>Body</p>
      </DetailPanel>,
    )
    const toggle = screen.getByRole('button', { name: 'Selected location' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Close Selected location' })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveFocus()
  })
})

describe('BottomSheet (mobile)', () => {
  function setup() {
    render(
      <DetailPanel layout="mobile" title="Selected location">
        <p>Body</p>
      </DetailPanel>,
    )
    return screen.getByRole('button', { name: /Selected location/ })
  }

  it('toggles on tap', async () => {
    const handle = setup()
    expect(handle).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(handle)
    expect(handle).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(handle)
    expect(handle).toHaveAttribute('aria-expanded', 'false')
  })

  it('expands on an upward drag and collapses on a downward drag', () => {
    const handle = setup()
    fireEvent.pointerDown(handle, { clientY: 600, pointerId: 1 })
    fireEvent.pointerMove(handle, { clientY: 520, pointerId: 1 })
    fireEvent.pointerUp(handle, { clientY: 520, pointerId: 1 })
    fireEvent.click(handle)
    expect(handle).toHaveAttribute('aria-expanded', 'true')

    fireEvent.pointerDown(handle, { clientY: 300, pointerId: 1 })
    fireEvent.pointerMove(handle, { clientY: 400, pointerId: 1 })
    fireEvent.pointerUp(handle, { clientY: 400, pointerId: 1 })
    fireEvent.click(handle)
    expect(handle).toHaveAttribute('aria-expanded', 'false')
  })

  it('ignores small drags', () => {
    const handle = setup()
    fireEvent.pointerDown(handle, { clientY: 600, pointerId: 1 })
    fireEvent.pointerUp(handle, { clientY: 590, pointerId: 1 })
    expect(handle).toHaveAttribute('aria-expanded', 'false')
  })
})
