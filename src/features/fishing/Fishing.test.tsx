import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ForecastProvider } from '../../app/forecast'
import { SavedPlacesProvider } from '../../app/savedPlaces'
import { SelectionProvider } from '../../app/selection'
import { useSelection } from '../../app/selectionContext'
import type { SawsCopy } from '../../services/warnings'
import type { MarineForecast, MarineHour, SecondOpinion } from '../../types/marine'
import type { Forecast } from '../../types/weather'
import { SYNTHETIC_START, syntheticForecast } from '../../test/fixtures'

const api = vi.hoisted(() => ({
  fetchForecast: vi.fn<() => Promise<Forecast>>(),
  fetchMarine: vi.fn<() => Promise<MarineForecast>>(),
  fetchSecondOpinion: vi.fn<() => Promise<SecondOpinion>>(),
  fetchSawsCopy: vi.fn<() => Promise<SawsCopy>>(),
}))
vi.mock('../../services/openMeteo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/openMeteo')>()),
  fetchForecast: api.fetchForecast,
}))
vi.mock('../../services/marine', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/marine')>()),
  fetchMarine: api.fetchMarine,
  fetchSecondOpinion: api.fetchSecondOpinion,
}))
vi.mock('../../services/warnings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/warnings')>()),
  fetchSawsCopy: api.fetchSawsCopy,
}))

const { FishingWorkspace } = await import('./Fishing')
const { LIMITS_STORAGE_KEY } = await import('./fishingRules')

const H = 3_600_000
/** Synthetic forecast: UTC, sunrise 06:00, sunset 18:00. Now is 05:30. */
const NOW = SYNTHETIC_START + 5.5 * H

function hour(i: number, o: Partial<MarineHour> = {}): MarineHour {
  return {
    time: new Date(SYNTHETIC_START + i * H),
    waveHeight: 1,
    waveDirection: 200,
    wavePeriod: 9,
    swellHeight: 0.8,
    swellDirection: 225,
    swellPeriod: 10,
    windWaveHeight: 0.2,
    seaTemperature: 15,
    seaLevel: Math.sin((i / 12.4) * 2 * Math.PI) * 0.8,
    currentSpeed: 0.5,
    currentDirection: 90,
    wind: 15,
    gusts: 25,
    windDirection: 135,
    visibility: 20000,
    weatherCode: 1,
    ...o,
  }
}

/** Calm until 10:00, windy from 10:00 to 13:00, calm again after. */
function marine(o: Partial<MarineForecast> = {}): MarineForecast {
  return {
    seaPoint: { lat: -34.21, lon: 18.46 },
    windPoint: { lat: -34.2, lon: 18.45 },
    distanceKm: 3,
    hours: Array.from({ length: 48 }, (_, i) => hour(i, i >= 10 && i < 13 ? { wind: 40, gusts: 55 } : {})),
    offshore: [],
    source: { provider: 'Open-Meteo', url: 'https://open-meteo.com/', retrievedAt: new Date(NOW) },
    ...o,
  }
}

/** GFS and WW3: wind 20 km/h, waves 1.2 m, rougher (2 m) from 08:00. */
function opinion(): SecondOpinion {
  return {
    windPoint: { lat: -34.25, lon: 18.5 },
    wavePoint: { lat: -34.25, lon: 18.5 },
    hours: Array.from({ length: 48 }, (_, i) => ({
      time: new Date(SYNTHETIC_START + i * H),
      wind: 20,
      gusts: 30,
      windDirection: 90,
      waveHeight: i >= 8 ? 2 : 1.2,
      wavePeriod: 7,
      waveDirection: 135,
    })),
    source: { provider: 'Open-Meteo', url: 'https://open-meteo.com/', retrievedAt: new Date(NOW) },
  }
}

const SIMONS_TOWN = { lat: -34.19, lon: 18.43, name: "Simon's Town", country: 'South Africa', countryCode: 'ZA', origin: 'search' as const }
const LONDON = { lat: 51.5, lon: -0.12, name: 'London', country: 'United Kingdom', countryCode: 'GB', origin: 'search' as const }

function Pick({ place }: { place: typeof SIMONS_TOWN }) {
  const { select } = useSelection()
  return (
    <button type="button" onClick={() => select(place)}>
      pick
    </button>
  )
}

async function setup(place = SIMONS_TOWN) {
  render(
    <SavedPlacesProvider>
      <SelectionProvider>
        <ForecastProvider>
          <Pick place={place} />
          <FishingWorkspace />
        </ForecastProvider>
      </SelectionProvider>
    </SavedPlacesProvider>,
  )
  await userEvent.click(screen.getByRole('button', { name: 'pick' }))
}

/** Switches the grid to one hour per column, where every hour has its own button. */
async function oneHour(hours: HTMLElement) {
  await userEvent.click(within(hours).getByRole('radio', { name: '1 h' }))
}

const copy = (alerts: SawsCopy['alerts'] = []): SawsCopy => ({ retrievedAt: new Date(NOW), alerts, missing: [], via: 'copy' })
/** A marine area around False Bay, like SAWS's "M_" zones. */
const FALSE_BAY: number[][] = [
  [18.3, -34.0],
  [18.9, -34.0],
  [18.9, -34.5],
  [18.3, -34.5],
  [18.3, -34.0],
]

beforeEach(() => {
  localStorage.clear()
  api.fetchForecast.mockReset().mockResolvedValue(syntheticForecast())
  api.fetchMarine.mockReset().mockResolvedValue(marine())
  api.fetchSawsCopy.mockReset().mockResolvedValue(copy())
  api.fetchSecondOpinion.mockReset().mockResolvedValue(opinion())
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(NOW))
})
afterEach(() => vi.useRealTimers())

describe('Fishing page', () => {
  it('asks for a launch site first', () => {
    render(
      <SavedPlacesProvider>
        <SelectionProvider>
          <ForecastProvider>
            <FishingWorkspace />
          </ForecastProvider>
        </SelectionProvider>
      </SavedPlacesProvider>,
    )
    expect(screen.getByRole('heading', { name: 'Choose a launch site' })).toBeInTheDocument()
  })

  it('lists the stretches within the limits, in daylight, around a windy spell', async () => {
    await setup()
    const hours = await screen.findByRole('region', { name: /Next \d+ hours/ })
    const summary = within(hours).getByText(/Within your limits:/)
    // 06:00–10:00 today, 13:00–18:00 today, 06:00–18:00 tomorrow.
    expect(summary).toHaveTextContent('Today 06:00–10:00 (4 h)')
    expect(summary).toHaveTextContent('Today 13:00–18:00 (5 h)')
    expect(summary).toHaveTextContent('Tomorrow 06:00–18:00 (12 h)')
    await oneHour(hours)
    expect(within(hours).getByRole('button', { name: 'Today 11:00: Outside your limits' })).toBeInTheDocument()
    expect(within(hours).getByRole('button', { name: 'Today 05:00: Outside your limits' })).toBeInTheDocument()
  })

  it('explains an hour in words when it is picked', async () => {
    await setup()
    const hours = await screen.findByRole('region', { name: /Next \d+ hours/ })
    await oneHour(hours)
    await userEvent.click(within(hours).getByRole('button', { name: 'Today 11:00: Outside your limits' }))
    expect(within(hours).getByText('Wind 40 km/h, above your 25 km/h')).toBeInTheDocument()
    expect(within(hours).getByText('Gusts 55 km/h, above your 35 km/h')).toBeInTheDocument()
  })

  it('rechecks and saves when the user changes a limit', async () => {
    await setup()
    const limits = await screen.findByRole('region', { name: 'Your limits' })
    await userEvent.click(within(limits).getByRole('button', { name: 'Edit limits' }))
    const wind = within(limits).getByLabelText('Highest mean wind')
    const gust = within(limits).getByLabelText('Highest gust')
    await userEvent.clear(wind)
    await userEvent.type(wind, '45')
    await userEvent.clear(gust)
    await userEvent.type(gust, '60')
    const hours = screen.getByRole('region', { name: /Next \d+ hours/ })
    expect(within(hours).getByText(/Within your limits:/)).toHaveTextContent('Today 06:00–18:00 (12 h)')
    expect(JSON.parse(localStorage.getItem(LIMITS_STORAGE_KEY)!)).toMatchObject({ wind: 45, gusts: 60 })
  })

  it('flags an out-of-range limit without using it', async () => {
    await setup()
    const limits = await screen.findByRole('region', { name: 'Your limits' })
    await userEvent.click(within(limits).getByRole('button', { name: 'Edit limits' }))
    const waves = within(limits).getByLabelText('Highest wave height')
    await userEvent.clear(waves)
    await userEvent.type(waves, '50')
    expect(waves).toHaveAttribute('aria-invalid', 'true')
    expect(within(limits).getByText(/Enter a value from 0.3 to 8 m/)).toBeInTheDocument()
    // "5" on the way to "50" was valid and is the value kept.
    expect(JSON.parse(localStorage.getItem(LIMITS_STORAGE_KEY)!).waveHeight).toBe(5)
  })

  it('lets a SAWS marine warning override the limits while it is in force', async () => {
    api.fetchSawsCopy.mockResolvedValue(
      copy([
        {
          id: 'w1',
          event: 'Damaging Waves',
          headline: null,
          level: 'Warning Level 4',
          severity: null,
          urgency: null,
          certainty: null,
          msgType: 'Alert',
          sent: new Date(NOW - H),
          onset: new Date(SYNTHETIC_START + 30 * H),
          expires: new Date(SYNTHETIC_START + 40 * H),
          description: 'Disruption of small harbours.',
          instruction: null,
          areas: ['M_False Bay'],
          polygons: [FALSE_BAY],
        },
      ]),
    )
    await setup()
    const warnings = await screen.findByRole('region', { name: 'Official warnings' })
    expect(await within(warnings).findByText('Damaging Waves')).toBeInTheDocument()
    expect(within(warnings).getByText('Overrides your limits')).toBeInTheDocument()
    const hours = screen.getByRole('region', { name: /Next \d+ hours/ })
    await oneHour(hours)
    expect(within(hours).getByRole('button', { name: 'Tomorrow 07:00: SAWS marine warning' })).toBeInTheDocument()
    expect(within(hours).getByText(/Within your limits:/)).toHaveTextContent('Tomorrow 16:00–18:00 (2 h)')
  })

  it('says when no official marine feed covers the place', async () => {
    api.fetchMarine.mockResolvedValue(marine({ seaPoint: { lat: 51.4, lon: 1.5 }, distanceKm: 113 }))
    await setup(LONDON)
    const warnings = await screen.findByRole('region', { name: 'Official warnings' })
    expect(within(warnings).getByText(/no official marine warning feed for this area/)).toBeInTheDocument()
    expect(api.fetchSawsCopy).not.toHaveBeenCalled()
    // A distant sea point is called out.
    expect(screen.getByText(/conditions at your launch may differ a lot/)).toBeInTheDocument()
  })

  it('says there is no sea forecast inland, rather than showing calm', async () => {
    api.fetchMarine.mockResolvedValue(marine({ seaPoint: null, distanceKm: null }))
    await setup()
    expect(await screen.findByRole('heading', { name: 'No sea forecast here' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /Next \d+ hours/ })).not.toBeInTheDocument()
  })

  it('treats hours with missing values as unknown, never within', async () => {
    api.fetchMarine.mockResolvedValue(marine({ hours: Array.from({ length: 48 }, (_, i) => hour(i, { waveHeight: null })) }))
    await setup()
    const hours = await screen.findByRole('region', { name: /Next \d+ hours/ })
    expect(within(hours).getByText(/No stretch of two or more hours/)).toBeInTheDocument()
    await oneHour(hours)
    expect(within(hours).getByRole('button', { name: 'Today 08:00: Cannot check: data missing' })).toBeInTheDocument()
  })

  it('checks waves against the roughest open sea within the chosen distance', async () => {
    const ring = (ringKm: number, height: number) => ({
      ringKm,
      bearing: 180,
      point: { lat: -34.6, lon: 18.4 },
      waveHeight: Array.from({ length: 48 }, () => height),
      wavePeriod: Array.from({ length: 48 }, () => 9),
      waveDirection: Array.from({ length: 48 }, () => 200),
    })
    // Calm at the coast, 1.4 m 20 km out, 1.8 m 40 km out.
    api.fetchMarine.mockResolvedValue(marine({ offshore: [ring(10, 1.1), ring(20, 1.4), ring(40, 1.8)] }))
    await setup()
    const hours = await screen.findByRole('region', { name: /Next \d+ hours/ })
    // Default 20 km: 1.4 m is within 1.5 m.
    expect(within(hours).getByText(/Within your limits:/)).toHaveTextContent('Today 06:00–10:00 (4 h)')
    expect(within(hours).getAllByText('1.4 m · 9 s from SSW').length).toBeGreaterThan(0)
    const limits = screen.getByRole('region', { name: 'Your limits' })
    await userEvent.click(within(limits).getByRole('button', { name: 'Edit limits' }))
    await userEvent.selectOptions(within(limits).getByLabelText('How far out you go'), '40 km')
    expect(within(hours).getByText(/No stretch of two or more hours/)).toBeInTheDocument()
    await oneHour(hours)
    await userEvent.click(within(hours).getByRole('button', { name: 'Today 08:00: Outside your limits' }))
    expect(within(hours).getAllByText('Waves 1.8 m within 40 km out, above your 1.5 m').length).toBeGreaterThan(0)
  })

  it('shows approximate tides with the official tables linked', async () => {
    await setup()
    const tides = await screen.findByRole('region', { name: /Tides/ })
    expect(within(tides).getAllByText('High').length).toBeGreaterThan(0)
    expect(within(tides).getByRole('link', { name: 'SA Navy Hydrographic Office' })).toBeInTheDocument()
  })

  it('names SAWS warnings that could not be read instead of giving the all-clear', async () => {
    const missing = [{ event: 'Damaging Waves', region: 'Western Cape', published: new Date(NOW), link: 'a', reason: 'gone' as const }]
    api.fetchSawsCopy.mockResolvedValue({ ...copy(), missing })
    await setup()
    const warnings = await screen.findByRole('region', { name: 'Official warnings' })
    expect(await within(warnings).findByText('1 SAWS warning can’t be shown.')).toBeInTheDocument()
    expect(within(warnings).getByText(/not counted against your limits/)).toBeInTheDocument()
    expect(within(warnings).queryByText(/No SAWS warning covers/)).not.toBeInTheDocument()
  })

  it('answers first: day blocks, a one-line warnings check and the limits folded into one line', async () => {
    await setup()
    const days = await screen.findByRole('region', { name: 'The next days at a glance' })
    const today = within(days).getByRole('article', { name: 'Today' })
    expect(within(today).getByText('Within your limits')).toBeInTheDocument()
    // The windy spell 10:00–13:00 splits the day; the longer stretch is the answer.
    expect(within(today).getByText((_, el) => el?.tagName === 'P' && el.textContent === '13:00–18:00 5 h')).toBeInTheDocument()
    expect(within(today).getByText(/^Wind 15 km\/h · gusts to 25 · waves 1.0 m · high tide/)).toBeInTheDocument()
    expect(within(days).getByRole('article', { name: 'Tomorrow' })).toBeInTheDocument()
    const warnings = screen.getByRole('region', { name: 'Official warnings' })
    expect(await within(warnings).findByText('No SAWS warning covers this place or its sea forecast point.')).toBeInTheDocument()
    const limits = screen.getByRole('region', { name: 'Your limits' })
    expect(within(limits).getByText(/wind up to 25 km\/h · gusts 35 km\/h · waves 1.5 m/)).toBeInTheDocument()
    expect(within(limits).queryByLabelText('Highest mean wind')).not.toBeInTheDocument()
    const edit = within(limits).getByRole('button', { name: 'Edit limits' })
    expect(edit).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(edit)
    expect(within(limits).getByLabelText('Highest mean wind')).toBeInTheDocument()
    expect(within(limits).getByRole('button', { name: 'Done' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('About this data')).toBeInTheDocument()
  })

  it('shows a week of moon and solunar times, labelled as a traditional guide', async () => {
    await setup()
    const moon = await screen.findByRole('region', { name: /^Moon and solunar times traditional/ })
    expect(within(moon).getByText('traditional guide, not a forecast')).toBeInTheDocument()
    const table = within(moon).getByRole('table')
    expect(within(table).getAllByRole('row').length).toBeGreaterThan(1)
    expect(within(table).getAllByText(/% lit/).length).toBe(within(table).getAllByRole('row').length - 1)
    expect(within(moon).getByText(/Next (major|minor) period:/)).toBeInTheDocument()
    expect(within(moon).getByText(/not a forecast: studies of it give mixed results/)).toBeInTheDocument()
  })

  it('shows the GFS and WW3 second opinion for the picked hour, flagging values above the limits', async () => {
    await setup()
    const hours = await screen.findByRole('region', { name: /Next \d+ hours/ })
    const second = await within(hours).findByRole('region', { name: /Second opinion: GFS and WW3/ })
    expect(within(second).getByText(/^1\.2 m · 7 s from SE$/)).toBeInTheDocument()
    expect(within(second).queryByText(/above your/)).not.toBeInTheDocument()
    await oneHour(hours)
    await userEvent.click(within(hours).getByRole('button', { name: /^Today 08:00:/ }))
    expect(within(second).getByText(/above your 1\.5 m/)).toBeInTheDocument()
    expect(within(second).getByText(/for comparison only/)).toBeInTheDocument()
  })

  it('keeps the page when the second opinion fails, and retries it', async () => {
    api.fetchSecondOpinion.mockRejectedValueOnce(new Error('down'))
    await setup()
    const hours = await screen.findByRole('region', { name: /Next \d+ hours/ })
    const second = within(hours).getByRole('region', { name: /Second opinion/ })
    await within(second).findByText(/could not be loaded.*own forecast above is unaffected/)
    await userEvent.click(within(second).getByRole('button', { name: 'Try again' }))
    expect(await within(second).findByText(/^1\.2 m · 7 s from SE$/)).toBeInTheDocument()
  })

  it('offers a retry when the sea forecast fails', async () => {
    api.fetchMarine.mockRejectedValueOnce(new Error('down'))
    await setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('region', { name: /Next \d+ hours/ })).toBeInTheDocument()
  })

  it('looks a week ahead, marks later days as less certain, and opens any day hour by hour', async () => {
    // Calm all week, except wind all through day 5 (18 Dec).
    api.fetchMarine.mockResolvedValue(
      marine({ hours: Array.from({ length: 168 }, (_, i) => hour(i, i >= 96 && i < 120 ? { wind: 60, gusts: 80 } : {})) }),
    )
    await setup()
    const days = await screen.findByRole('region', { name: 'The next days at a glance' })
    expect(within(days).getAllByRole('article')).toHaveLength(3)
    const later = screen.getByRole('region', { name: 'Later this week less certain' })
    const rows = within(later).getAllByRole('listitem')
    expect(rows).toHaveLength(4)
    expect(rows[1]).toHaveTextContent('Fri 18 Dec')
    expect(rows[1]).toHaveTextContent('No window')
    expect(rows[1]).toHaveTextContent('Outside your limits')

    await userEvent.click(within(rows[1]).getByRole('button', { name: 'Hour by hour from Fri 18 Dec' }))
    const hours = screen.getByRole('region', { name: /^48 hours from Fri 18 Dec/ })
    expect(hours).toHaveFocus()
    await oneHour(hours)
    expect(within(hours).getByRole('button', { name: 'Fri 18 Dec 00:00: Outside your limits' })).toBeInTheDocument()
    expect(within(hours).getByText(/Within your limits:/)).toHaveTextContent('Sat 19 Dec 06:00–18:00 (12 h)')

    await userEvent.selectOptions(within(hours).getByRole('combobox', { name: 'Start from' }), 'Now')
    expect(screen.getByRole('region', { name: /^Next 48 hours/ })).toBeInTheDocument()
  })

  describe('on a phone', () => {
    beforeEach(() => {
      vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
    })
    afterEach(() => vi.unstubAllGlobals())

    it('shows one part at a time, with warnings and the safety line always there', async () => {
      await setup()
      await screen.findByRole('region', { name: 'The next days at a glance' })
      expect(screen.queryByRole('region', { name: /Next \d+ hours/ })).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('radio', { name: 'Hourly' }))
      expect(screen.getByRole('region', { name: /Next \d+ hours/ })).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'The next days at a glance' })).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('radio', { name: 'Tides & moon' }))
      expect(screen.getByRole('region', { name: /Tides/ })).toBeInTheDocument()
      expect(screen.getByRole('region', { name: 'Official warnings' })).toBeInTheDocument()
      expect(screen.getByText(/it does not decide what is safe/)).toBeInTheDocument()
    })
  })
})
