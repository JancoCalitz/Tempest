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
  function Sheet({ reveal = null }: { reveal?: string | null }) {
    return (
      <DetailPanel layout="mobile" title="Selected location" revealKey={reveal}>
        <p>Body</p>
      </DetailPanel>
    )
  }

  function setup(reveal: string | null = null) {
    const view = render(<Sheet reveal={reveal} />)
    const handle = screen.getByRole('button', { name: /Selected location/ })
    const sheet = screen.getByRole('region', { name: 'Selected location' })
    return { handle, sheet, rerender: (r: string | null) => view.rerender(<Sheet reveal={r} />) }
  }

  const drag = (handle: HTMLElement, from: number, to: number) => {
    fireEvent.pointerDown(handle, { clientY: from, pointerId: 1 })
    fireEvent.pointerMove(handle, { clientY: to, pointerId: 1 })
    fireEvent.pointerUp(handle, { clientY: to, pointerId: 1 })
    fireEvent.click(handle)
  }

  it('starts as a peek with its body out of the tab order', () => {
    const { handle, sheet } = setup()
    expect(handle).toHaveAttribute('aria-expanded', 'false')
    expect(sheet).toHaveAttribute('data-snap', 'peek')
    expect(screen.getByText('Body').parentElement).toHaveAttribute('inert')
    expect(handle).toHaveAccessibleName(/Show details/)
  })

  it('steps peek → half → full → peek on tap', async () => {
    const { handle, sheet } = setup()
    await userEvent.click(handle)
    expect(sheet).toHaveAttribute('data-snap', 'half')
    expect(handle).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(handle)
    expect(sheet).toHaveAttribute('data-snap', 'full')
    expect(handle).toHaveAccessibleName(/Collapse details/)
    await userEvent.click(handle)
    expect(sheet).toHaveAttribute('data-snap', 'peek')
  })

  it('moves one snap per drag, and not past either end', () => {
    const { handle, sheet } = setup()
    drag(handle, 600, 520)
    expect(sheet).toHaveAttribute('data-snap', 'half')
    drag(handle, 500, 420)
    expect(sheet).toHaveAttribute('data-snap', 'full')
    drag(handle, 300, 200)
    expect(sheet).toHaveAttribute('data-snap', 'full')
    drag(handle, 300, 400)
    expect(sheet).toHaveAttribute('data-snap', 'half')
    drag(handle, 400, 500)
    expect(sheet).toHaveAttribute('data-snap', 'peek')
  })

  it('moves two snaps for a long drag, so the sheet settles near the finger', () => {
    const { handle, sheet } = setup()
    // jsdom's viewport is 768 px high; 40 % of it is about 307 px.
    drag(handle, 700, 100)
    expect(sheet).toHaveAttribute('data-snap', 'full')
    drag(handle, 100, 700)
    expect(sheet).toHaveAttribute('data-snap', 'peek')
  })

  it('ignores small drags', () => {
    const { handle, sheet } = setup()
    fireEvent.pointerDown(handle, { clientY: 600, pointerId: 1 })
    fireEvent.pointerUp(handle, { clientY: 590, pointerId: 1 })
    expect(sheet).toHaveAttribute('data-snap', 'peek')
  })

  it('collapses to a peek with Escape', async () => {
    const { handle, sheet } = setup()
    await userEvent.click(handle)
    await userEvent.keyboard('{Escape}')
    expect(sheet).toHaveAttribute('data-snap', 'peek')
  })

  it('opens to half height when something new is revealed, but not on first render', () => {
    const { sheet, rerender } = setup('cape-town')
    expect(sheet).toHaveAttribute('data-snap', 'peek')
    rerender('oslo')
    expect(sheet).toHaveAttribute('data-snap', 'half')
  })

  it('leaves a fully open sheet alone on reveal', async () => {
    const { handle, sheet, rerender } = setup('a')
    await userEvent.click(handle)
    await userEvent.click(handle)
    rerender('b')
    expect(sheet).toHaveAttribute('data-snap', 'full')
  })
})

describe('Drawer reveal (tablet)', () => {
  function Drawer({ reveal }: { reveal: string | null }) {
    return (
      <>
        <button type="button">elsewhere</button>
        <DetailPanel layout="tablet" title="Location" revealKey={reveal}>
          <p>Body</p>
        </DetailPanel>
      </>
    )
  }

  it('opens for a new selection without taking focus', () => {
    const view = render(<Drawer reveal={null} />)
    const elsewhere = screen.getByRole('button', { name: 'elsewhere' })
    elsewhere.focus()
    view.rerender(<Drawer reveal="cape-town" />)
    expect(screen.getByRole('button', { name: 'Location' })).toHaveAttribute('aria-expanded', 'true')
    expect(elsewhere).toHaveFocus()
  })
})
