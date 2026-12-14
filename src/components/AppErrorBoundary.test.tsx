import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AppErrorBoundary } from './AppErrorBoundary'

function Broken(): never {
  throw new Error('Boom in a component')
}

describe('AppErrorBoundary', () => {
  it('replaces a crashed app with an explanation and a reload button', () => {
    // React logs caught errors; keep the test output clean.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <AppErrorBoundary>
        <Broken />
      </AppErrorBoundary>,
    )
    expect(screen.getByRole('heading', { name: 'Tempest stopped working' })).toBeInTheDocument()
    expect(screen.getByText('Boom in a component')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload Tempest' })).toBeEnabled()
    spy.mockRestore()
  })
})
