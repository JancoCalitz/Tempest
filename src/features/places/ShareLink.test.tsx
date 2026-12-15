import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ShareLink } from './ShareLink'

const place = { lat: -34.4, lon: 20.84, name: 'Witsand', origin: 'search' as const }

describe('ShareLink', () => {
  it('copies a link to this section and place', async () => {
    window.location.hash = '#/fishing'
    const user = userEvent.setup()
    render(<ShareLink place={place} />)
    await user.click(screen.getByRole('button', { name: 'Share link' }))
    expect(await screen.findByText('Link copied')).toBeInTheDocument()
    expect(await navigator.clipboard.readText()).toMatch(/#\/fishing\?lat=-34\.4&lon=20\.84&name=Witsand$/)
  })

  it('shows the link when the clipboard is blocked', async () => {
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('blocked'))
    render(<ShareLink place={place} />)
    await user.click(screen.getByRole('button', { name: 'Share link' }))
    expect(await screen.findByRole('textbox', { name: 'Link to this place' })).toHaveValue(
      `${window.location.origin}/#/fishing?lat=-34.4&lon=20.84&name=Witsand`,
    )
  })
})
