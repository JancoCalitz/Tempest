import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Button } from './Button'
import { EmptyState, ErrorState, LoadingState } from './States'

describe('state components', () => {
  it('announces loading politely', () => {
    render(<LoadingState label="Fetching forecast for Cape Town" />)
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Fetching forecast for Cape Town')
    expect(status).toHaveAttribute('aria-live', 'polite')
  })

  it('renders errors as alerts with a working retry', async () => {
    const onRetry = vi.fn()
    render(<ErrorState title="Forecast unavailable" message="Open-Meteo did not respond." onRetry={onRetry} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Forecast unavailable')
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledOnce()
  })

  it('omits the retry button when no handler is given', () => {
    render(<ErrorState title="No coverage" message="Radar is not available here." />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('renders an empty state heading and body', () => {
    render(<EmptyState title="No saved places">Saved places appear here.</EmptyState>)
    expect(screen.getByRole('heading', { name: 'No saved places' })).toBeInTheDocument()
    expect(screen.getByText('Saved places appear here.')).toBeInTheDocument()
  })
})

describe('Button', () => {
  it('defaults to type="button" and respects disabled', async () => {
    const onClick = vi.fn()
    render(
      <Button disabled onClick={onClick}>
        Play
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Play' })
    expect(button).toHaveAttribute('type', 'button')
    await userEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })
})
