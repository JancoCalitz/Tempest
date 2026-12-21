import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UnitsProvider } from '../../app/units'
import type { OfficialAlert, SourceOutcome } from '../../types/warnings'
import type { Place } from '../../types/weather'

const api = vi.hoisted(() => ({ fetchWarnings: vi.fn<(p: Place) => Promise<SourceOutcome[]>>() }))
vi.mock('../../services/warnings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/warnings')>()),
  fetchWarnings: api.fetchWarnings,
}))

const { WARNING_SOURCES } = await import('../../services/warnings')
const { OfficialWarnings } = await import('./OfficialWarnings')

const BERLIN: Place = { lat: 52.5, lon: 13.4, name: 'Berlin', countryCode: 'DE', origin: 'search' }

const frost: OfficialAlert = {
  id: 'a',
  source: 'dwd',
  event: 'FROST',
  headline: 'Amtliche WARNUNG vor FROST',
  terms: [
    { label: 'Severity', value: 'Minor' },
    { label: 'Certainty', value: 'Likely' },
  ],
  issued: new Date('2026-12-14T10:20:00Z'),
  onset: new Date('2026-12-14T11:00:00Z'),
  until: new Date('2026-12-15T02:00:00Z'),
  untilLabel: 'Expires',
  area: 'Berlin-Kreuzberg',
  description: 'Es tritt leichter Frost auf.',
  instruction: null,
  link: 'https://dwd.de/warnungen',
}

function setup(place = BERLIN) {
  render(
    <UnitsProvider>
      <OfficialWarnings place={place} timeZone="Europe/Berlin" />
    </UnitsProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  api.fetchWarnings.mockReset()
  // The fixture's warning runs until 02:00 UTC on 15 Dec.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-14T10:30:00Z'))
})

afterEach(() => vi.useRealTimers())

describe('OfficialWarnings', () => {
  it('shows alerts as issued, with local times and the source', async () => {
    api.fetchWarnings.mockResolvedValue([
      { source: WARNING_SOURCES.dwd, status: 'ok', alerts: [frost], retrievedAt: new Date() },
    ])
    setup()
    expect(screen.getByRole('status')).toHaveTextContent('Checking official warnings')

    const heading = await screen.findByRole('heading', { name: 'FROST' })
    expect(heading).toHaveAttribute('lang', 'de')
    const alert = heading.closest('article')!
    expect(within(alert).getByText('Minor')).toBeInTheDocument()
    expect(within(alert).getByText(/^Tue 15 Dec 03:00 (CET|GMT\+1)$/)).toBeInTheDocument()
    expect(within(alert).getByText(/Full text \(in German, as issued\)/)).toBeInTheDocument()
    expect(within(alert).getByRole('link', { name: 'Official details' })).toHaveAttribute('href', 'https://dwd.de/warnungen')
    expect(screen.getByText(/Quelle: Deutscher Wetterdienst/)).toBeInTheDocument()
    expect(screen.getByText(/Tempest is not a warning authority/)).toBeInTheDocument()
  })

  it('tags a warning whose own text mentions hail, and only then', async () => {
    const storm = { ...frost, id: 's', source: 'saws' as const, event: 'Severe Thunderstorms', description: 'Damage due to wind and hail.' }
    api.fetchWarnings.mockResolvedValue([
      { source: WARNING_SOURCES.saws, status: 'ok', alerts: [storm, frost], retrievedAt: new Date() },
    ])
    setup()
    const stormItem = (await screen.findByRole('heading', { name: 'Severe Thunderstorms' })).closest('article')!
    expect(within(stormItem).getByText('Mentions hail')).toBeInTheDocument()
    const frostItem = screen.getByRole('heading', { name: 'FROST' }).closest('article')!
    expect(within(frostItem).queryByText('Mentions hail')).not.toBeInTheDocument()
    // The source line says how current Tempest's SAWS data can be.
    expect(screen.getByText(/can lag behind SAWS|at most a few minutes old/)).toBeInTheDocument()
  })

  it('says when a covered place has no active warnings', async () => {
    api.fetchWarnings.mockResolvedValue([{ source: WARNING_SOURCES.nws, status: 'ok', alerts: [], retrievedAt: new Date() }])
    setup({ lat: 39.74, lon: -104.99, countryCode: 'US', origin: 'search' })
    expect(await screen.findByText('No active warnings from US National Weather Service for this location.')).toBeInTheDocument()
  })

  it('shows what could be read and names what could not, without claiming "no warnings"', async () => {
    const missing = [
      { event: 'Severe Thunderstorms', region: 'Gauteng', published: new Date('2026-12-13T07:20:00Z'), link: 'a', reason: 'gone' as const },
    ]
    const outcome = { source: WARNING_SOURCES.saws, status: 'ok' as const, missing, retrievedAt: new Date() }
    api.fetchWarnings.mockResolvedValue([{ ...outcome, alerts: [] }])
    setup()
    expect(await screen.findByText('1 SAWS warning can’t be shown.')).toBeInTheDocument()
    expect(screen.getByRole('listitem')).toHaveTextContent('Severe Thunderstorms, Gauteng, issued Sun 13 Dec: details missing at SAWS')
    expect(screen.getByText(/can also cover its neighbours/)).toBeInTheDocument()
    expect(screen.queryByText(/No active warnings/)).not.toBeInTheDocument()

    cleanup()
    api.fetchWarnings.mockResolvedValue([{ ...outcome, alerts: [{ ...frost, source: 'saws', event: 'Damaging Winds' }] }])
    setup()
    expect(await screen.findByRole('heading', { name: 'Damaging Winds' })).toBeInTheDocument()
    expect(screen.getByText('1 SAWS warning can’t be shown.')).toBeInTheDocument()
  })

  it('hides an alert whose stated end has passed', async () => {
    const ended = { ...frost, until: new Date(Date.now() - 60_000) }
    api.fetchWarnings.mockResolvedValue([{ source: WARNING_SOURCES.dwd, status: 'ok', alerts: [ended], retrievedAt: new Date() }])
    setup()
    expect(await screen.findByText('No active warnings from Deutscher Wetterdienst for this location.')).toBeInTheDocument()
  })

  it('never implies "no warnings" where no feed is connected', async () => {
    api.fetchWarnings.mockResolvedValue([])
    setup({ lat: -33.9, lon: 18.4, countryCode: 'ZA', origin: 'search' })
    expect(await screen.findByText('No official warning feed is connected for this location.')).toBeInTheDocument()
    expect(screen.getByText(/This does not mean there are no\s+warnings/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'WMO list of national services' })).toBeInTheDocument()
  })

  it('reports a failed check with a link to the source and a retry', async () => {
    api.fetchWarnings
      .mockResolvedValueOnce([{ source: WARNING_SOURCES.dwd, status: 'error', message: 'Deutscher Wetterdienst did not answer in time.' }])
      .mockResolvedValueOnce([{ source: WARNING_SOURCES.dwd, status: 'ok', alerts: [frost], retrievedAt: new Date() }])
    setup()
    const problem = await screen.findByRole('alert')
    expect(problem).toHaveTextContent('did not answer in time. Warnings for this location could not be checked')
    await userEvent.click(within(problem).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'FROST' })).toBeInTheDocument()
  })
})
