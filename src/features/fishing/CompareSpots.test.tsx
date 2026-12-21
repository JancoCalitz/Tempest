import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SavedPlacesProvider } from '../../app/savedPlaces'
import { PLACES_STORAGE_KEY } from '../../app/savedPlacesStorage'
import type { SawsCopy } from '../../services/warnings'
import { SYNTHETIC_START, syntheticForecast } from '../../test/fixtures'
import type { MarineForecast, MarineHour } from '../../types/marine'
import type { Forecast } from '../../types/weather'

const api = vi.hoisted(() => ({
  fetchForecast: vi.fn<() => Promise<Forecast>>(),
  fetchMarine: vi.fn<(lat: number, lon: number) => Promise<MarineForecast>>(),
  fetchSawsCopy: vi.fn<() => Promise<SawsCopy>>(),
}))
vi.mock('../../services/openMeteo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/openMeteo')>()),
  fetchForecast: api.fetchForecast,
}))
vi.mock('../../services/marine', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/marine')>()),
  fetchMarine: api.fetchMarine,
}))
vi.mock('../../services/warnings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/warnings')>()),
  fetchSawsCopy: api.fetchSawsCopy,
}))

const { WeatherServiceError } = await import('../../services/openMeteo')
const { CompareSpots } = await import('./CompareSpots')

const H = 3_600_000
/** Synthetic forecast: UTC, sunrise 06:00, sunset 18:00. Now is 05:30. */
const NOW = SYNTHETIC_START + 5.5 * H

const SA = { country: 'South Africa', countryCode: 'ZA', origin: 'search' }
const WITSAND = { lat: -34.39, lon: 20.84, name: 'Witsand', ...SA }
const STRUISBAAI = { lat: -34.8, lon: 20.04, name: 'Struisbaai', ...SA }
const PRETORIA = { lat: -25.75, lon: 28.19, name: 'Pretoria', ...SA }

/** 48 calm hours, with gale-force wind in the hours given. */
function marine(lat: number, windy: (i: number) => boolean = () => false): MarineForecast {
  const hour = (i: number): MarineHour => ({
    time: new Date(SYNTHETIC_START + i * H),
    waveHeight: 1,
    waveDirection: 200,
    wavePeriod: 9,
    swellHeight: 0.8,
    swellDirection: 225,
    swellPeriod: 10,
    windWaveHeight: 0.2,
    seaTemperature: 15,
    seaLevel: null,
    currentSpeed: 0.5,
    currentDirection: 90,
    wind: windy(i) ? 60 : 15,
    gusts: windy(i) ? 80 : 25,
    windDirection: 135,
    visibility: 20000,
    weatherCode: 1,
  })
  return {
    seaPoint: { lat, lon: 20.5 },
    windPoint: { lat, lon: 20.5 },
    distanceKm: 3,
    hours: Array.from({ length: 48 }, (_, i) => hour(i)),
    offshore: [],
    source: { provider: 'Open-Meteo', url: 'https://open-meteo.com/', retrievedAt: new Date(NOW) },
  }
}

const onOpen = vi.fn()
function setup(...places: object[]) {
  localStorage.setItem(PLACES_STORAGE_KEY, JSON.stringify(places))
  return render(
    <SavedPlacesProvider>
      <CompareSpots onOpen={onOpen} />
    </SavedPlacesProvider>,
  )
}
const row = (day: HTMLElement, name: string) =>
  within(day)
    .getAllByRole('listitem')
    .find((li) => li.textContent?.includes(name))!

beforeEach(() => {
  localStorage.clear()
  onOpen.mockReset()
  api.fetchForecast.mockReset().mockResolvedValue(syntheticForecast())
  // Witsand blows from 10:00 today; Struisbaai is out all tomorrow.
  api.fetchMarine.mockReset().mockImplementation(async (lat) => {
    if (lat === PRETORIA.lat) return { ...marine(lat), seaPoint: null, hours: [] }
    return marine(lat, lat === WITSAND.lat ? (i) => i >= 10 && i < 24 : (i) => i >= 24)
  })
  api.fetchSawsCopy.mockReset().mockResolvedValue({ retrievedAt: new Date(NOW), alerts: [], missing: [], via: 'relay' })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(NOW))
})
afterEach(() => vi.useRealTimers())

describe('CompareSpots', () => {
  it('asks for two saved spots first', () => {
    setup(WITSAND)
    expect(screen.getByRole('heading', { name: 'Save two spots to compare' })).toBeInTheDocument()
    expect(screen.getByText('Saved so far: Witsand.')).toBeInTheDocument()
    expect(api.fetchMarine).not.toHaveBeenCalled()
  })

  it('marks the longest window each day, and opens a spot', async () => {
    setup(WITSAND, STRUISBAAI)
    await screen.findAllByText('Longest window')
    const today = screen.getByRole('region', { name: 'Today' })
    expect(row(today, 'Witsand')).toHaveTextContent('06:00–10:00 4 h')
    expect(row(today, 'Witsand')).not.toHaveTextContent('Longest window')
    expect(row(today, 'Struisbaai')).toHaveTextContent('06:00–18:00 12 h')
    expect(row(today, 'Struisbaai')).toHaveTextContent('Longest window')

    const tomorrow = screen.getByRole('region', { name: 'Tomorrow' })
    expect(row(tomorrow, 'Witsand')).toHaveTextContent('Longest window')
    expect(row(tomorrow, 'Struisbaai')).toHaveTextContent('No window')
    expect(row(tomorrow, 'Struisbaai')).toHaveTextContent('Outside your limits')
    expect(api.fetchSawsCopy).toHaveBeenCalledTimes(1)

    await userEvent.click(within(today).getByRole('button', { name: /Struisbaai/ }))
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ name: 'Struisbaai' }))
  })

  it('says when a saved place has no sea, and remembers it was unticked', async () => {
    const view = setup(WITSAND, STRUISBAAI, PRETORIA)
    expect(await screen.findByText(/No sea forecast for Pretoria/)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Pretoria.*No sea here/ })).toBeChecked()
    expect(row(screen.getByRole('region', { name: 'Today' }), 'Pretoria')).toBeUndefined()

    await userEvent.click(screen.getByRole('checkbox', { name: /Pretoria/ }))
    expect(screen.queryByText(/No sea forecast/)).not.toBeInTheDocument()
    view.unmount()
    setup(WITSAND, STRUISBAAI, PRETORIA)
    expect(screen.getByRole('checkbox', { name: /Pretoria/ })).not.toBeChecked()
    await screen.findAllByText('Longest window')
  })

  it('names a spot that failed and retries it', async () => {
    const calm = api.fetchMarine.getMockImplementation()!
    api.fetchMarine.mockImplementation(async (lat, lon) => {
      if (lat === STRUISBAAI.lat) throw new WeatherServiceError('network', 'Could not reach Open-Meteo.')
      return calm(lat, lon)
    })
    setup(WITSAND, STRUISBAAI)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No forecast for Struisbaai. Could not reach Open-Meteo.')
    api.fetchMarine.mockImplementation(calm)
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findAllByText('Longest window')).toHaveLength(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says SAWS warnings are missing when they cannot be loaded', async () => {
    api.fetchSawsCopy.mockRejectedValue(new Error('down'))
    setup(WITSAND, STRUISBAAI)
    expect(await screen.findByRole('alert')).toHaveTextContent('not included below')
  })

  it('names SAWS warnings that could not be read', async () => {
    const missing = [{ event: 'Damaging Waves', region: 'Western Cape', published: new Date(NOW - H), link: 'a', reason: 'gone' as const }]
    api.fetchSawsCopy.mockResolvedValue({ retrievedAt: new Date(NOW), alerts: [], missing, via: 'relay' })
    setup(WITSAND, STRUISBAAI)
    expect(await screen.findByText('1 SAWS warning can’t be shown.')).toBeInTheDocument()
    expect(screen.getByText(/Damaging Waves, Western Cape/)).toBeInTheDocument()
    expect(screen.getByText(/not included below/)).toBeInTheDocument()
  })

  it('counts a SAWS marine warning at the spot it covers', async () => {
    api.fetchSawsCopy.mockResolvedValue({
      retrievedAt: new Date(NOW),
      via: 'relay',
      missing: [],
      alerts: [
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
          onset: new Date(SYNTHETIC_START),
          expires: new Date(SYNTHETIC_START + 24 * H),
          description: '',
          instruction: null,
          areas: ['M_Struisbaai'],
          polygons: [[[19.9, -34.7], [20.2, -34.7], [20.2, -34.9], [19.9, -34.9], [19.9, -34.7]]],
        },
      ],
    })
    setup(WITSAND, STRUISBAAI)
    await screen.findAllByText('Longest window')
    const today = screen.getByRole('region', { name: 'Today' })
    expect(row(today, 'Struisbaai')).toHaveTextContent('No windowSAWS marine warning')
    expect(row(today, 'Witsand')).toHaveTextContent('Longest window')
  })
})
