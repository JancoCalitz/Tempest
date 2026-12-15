import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { UnitsProvider } from '../../app/units'
import { SettingsButton } from './SettingsButton'

beforeEach(() => {
  localStorage.clear()
  // jsdom has the element but not its modal behaviour.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
})

describe('Settings', () => {
  it('opens units, display and privacy in a dialog, and closes again', async () => {
    render(
      <UnitsProvider>
        <SettingsButton />
      </UnitsProvider>,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Settings' }))
    const dialog = screen.getByRole('dialog', { name: 'Settings' })
    for (const name of ['Units', 'Display', 'About and privacy']) {
      expect(within(dialog).getByRole('heading', { name })).toBeInTheDocument()
    }
    await userEvent.click(within(dialog).getByRole('button', { name: 'Imperial' }))
    expect(within(dialog).getByRole('radio', { name: '°F' })).toBeChecked()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close settings' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
