import { act, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'

// jsdom has no WebGL; the globe itself is covered in GlobeView.test.tsx.
vi.mock('./features/globe/webgl', () => ({ hasWebGL: () => false }))

async function goTo(hash: string) {
  await act(async () => {
    window.location.hash = hash
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
}

describe('App shell', () => {
  afterEach(() => {
    window.location.hash = ''
  })

  it('shows the brand, UTC clock and all five sections', () => {
    render(<App />)
    expect(screen.getByRole('link', { name: 'Tempest' })).toBeInTheDocument()
    expect(screen.getByText('UTC')).toBeInTheDocument()

    const nav = screen.getByRole('navigation', { name: 'Sections' })
    const labels = within(nav)
      .getAllByRole('link')
      .map((a) => a.textContent)
    expect(labels).toEqual(['Explore', 'Radar', 'Forecasts', 'Lab', 'Insights'])
  })

  it('marks the current section and follows navigation', async () => {
    render(<App />)
    const nav = screen.getByRole('navigation', { name: 'Sections' })
    expect(within(nav).getByRole('link', { name: 'Explore' })).toHaveAttribute('aria-current', 'page')

    await goTo('#/lab')
    expect(within(nav).getByRole('link', { name: 'Lab' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Explore' })).not.toHaveAttribute('aria-current')
  })

  it('keeps one globe for the session: hidden, not rebuilt, in other sections', async () => {
    render(<App />)
    // Without WebGL the globe slot shows its error state, which stands in for it here.
    const globe = screen.getByRole('heading', { name: '3D globe unavailable' })
    await goTo('#/forecasts')
    expect(globe).not.toBeVisible()
    await goTo('#/explore')
    expect(screen.getByRole('heading', { name: '3D globe unavailable' })).toBe(globe)
    expect(globe).toBeVisible()
  })

  it('does not load the globe for a section opened directly', async () => {
    await goTo('#/insights')
    render(<App />)
    expect(screen.queryByRole('heading', { name: '3D globe unavailable', hidden: true })).toBeNull()
  })

  it('offers an enabled place search', () => {
    render(<App />)
    expect(screen.getByRole('combobox', { name: 'Search places' })).toBeEnabled()
  })
})

describe('Timeline', () => {
  afterEach(() => {
    window.location.hash = ''
  })

  it('is shown on time-driven sections with every control disabled', async () => {
    render(<App />)
    const timeline = screen.getByRole('region', { name: 'Timeline' })
    for (const name of ['Previous hour', 'Play', 'Next hour']) {
      expect(within(timeline).getByRole('button', { name })).toBeDisabled()
    }
    expect(within(timeline).getByRole('combobox', { name: 'Playback speed' })).toBeDisabled()
    expect(timeline).toHaveTextContent('No layer on')

    await goTo('#/forecasts')
    expect(screen.queryByRole('region', { name: 'Timeline' })).not.toBeInTheDocument()
  })
})

describe('Sections', () => {
  afterEach(() => {
    window.location.hash = ''
  })

  it('Explore shows the location panel with honest empty states', () => {
    render(<App />)
    const panel = screen.getByRole('complementary', { name: 'Location' })
    expect(within(panel).getByRole('heading', { name: 'No location selected' })).toBeInTheDocument()
    expect(within(panel).getByRole('heading', { name: 'Saved places' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('3D globe unavailable')
  })

  it('Radar separates model forecast layers from unconnected observed ones', async () => {
    render(<App />)
    await goTo('#/radar')
    const panel = screen.getByRole('complementary', { name: 'Layers' })
    expect(within(panel).getByRole('heading', { name: 'Observed' })).toBeInTheDocument()
    expect(within(panel).getByRole('heading', { name: 'Model forecast' })).toBeInTheDocument()

    // Observed layers have no provider, so they cannot be switched on.
    const switches = within(panel).getAllByRole('switch')
    expect(switches.length).toBeGreaterThan(0)
    switches.forEach((s) => expect(s).toBeDisabled())
    expect(within(panel).getByRole('switch', { name: 'Precipitation radar' })).toHaveAccessibleDescription(
      'No radar provider connected',
    )

    // Forecast layers start off; opacity is unavailable until one is on.
    expect(within(panel).getByRole('radio', { name: 'Off' })).toBeChecked()
    expect(within(panel).getByRole('radio', { name: 'Temperature at 2 m' })).toBeEnabled()
    expect(within(panel).getByRole('slider', { name: 'Opacity' })).toBeDisabled()
  })

  it.each([
    ['#/forecasts', 'Choose a location'],
    ['#/lab', 'Choose a location'],
    ['#/insights', 'Choose a location'],
  ])('%s is full width with its empty state', async (hash, heading) => {
    render(<App />)
    await goTo(hash)
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })
})
