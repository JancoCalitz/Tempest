import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SelectionProvider } from '../../app/selection'
import { useSelection } from '../../app/selectionContext'
import { UnitsProvider } from '../../app/units'
import type { ModelForecast, ModelId, ModelRun, ModelSeries } from '../../types/models'

const api = vi.hoisted(() => ({
  fetchModelForecast: vi.fn<() => Promise<ModelForecast>>(),
  fetchModelRun: vi.fn<(id: ModelId) => Promise<ModelRun>>(),
}))
vi.mock('../../services/openMeteo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/openMeteo')>()),
  fetchModelForecast: api.fetchModelForecast,
  fetchModelRun: api.fetchModelRun,
}))
vi.mock('../charts/Chart', () => ({ default: () => <div data-testid="chart" /> }))

const { WeatherServiceError } = await import('../../services/openMeteo')
const { LabWorkspace } = await import('./Lab')

const START = Date.UTC(2026, 11, 14, 0)
const H = 3_600_000
const HOURS = 72

function series(t: number, until = HOURS): ModelSeries {
  const col = (v: number) => Array.from({ length: HOURS }, (_, i) => (i < until ? v : null))
  return { temperature: col(t), precipitation: col(0), windSpeed: col(t) }
}

function modelForecast(): ModelForecast {
  return {
    gridLat: 51.5,
    gridLon: -0.12,
    timezone: 'Europe/London',
    timezoneAbbreviation: 'GMT',
    times: Array.from({ length: HOURS }, (_, i) => new Date(START + i * H)),
    series: {
      ecmwf: series(8),
      gfs: series(10),
      icon: series(9),
      ukmo: series(8),
      arpege: series(7, 30),
      jma: series(11),
    },
    source: { provider: 'Open-Meteo', url: 'https://open-meteo.com/', retrievedAt: new Date(START) },
  }
}

function run(id: ModelId, initialised = START): ModelRun {
  return {
    model: id,
    initialised: new Date(initialised),
    available: new Date(initialised + 6 * H),
    updateHours: 6,
    stepHours: id === 'ecmwf' ? 3 : 1,
    dataEnd: new Date(initialised + 240 * H),
  }
}

function Pick() {
  const { select } = useSelection()
  return (
    <button type="button" onClick={() => select({ lat: 51.5, lon: -0.12, name: 'London', country: 'United Kingdom', origin: 'search' })}>
      pick
    </button>
  )
}

function setup() {
  render(
    <UnitsProvider>
      <SelectionProvider>
        <Pick />
        <LabWorkspace />
      </SelectionProvider>
    </UnitsProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  api.fetchModelForecast.mockReset().mockResolvedValue(modelForecast())
  api.fetchModelRun.mockReset().mockImplementation(async (id) => run(id))
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(START + 9.5 * H))
})

afterEach(() => vi.useRealTimers())

describe('Model lab', () => {
  it('asks for a place first', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'Choose a location' })).toBeInTheDocument()
    expect(api.fetchModelForecast).not.toHaveBeenCalled()
  })

  it('compares three models by default, with run times and a summary table', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    expect(await screen.findByTestId('chart')).toBeInTheDocument()

    const picker = screen.getByRole('group', { name: /Models to compare/ })
    expect(within(picker).getByRole('checkbox', { name: /ECMWF IFS/ })).toBeChecked()
    expect(within(picker).getByRole('checkbox', { name: /NOAA GFS/ })).toBeChecked()
    expect(within(picker).getByRole('checkbox', { name: /DWD ICON/ })).toBeChecked()
    // Three is the colour-safe limit.
    expect(within(picker).getByRole('checkbox', { name: /JMA GSM/ })).toBeDisabled()
    expect(within(picker).getAllByText('run 00:00 UTC Mon 14 Dec')).toHaveLength(6)

    const figure = screen.getByRole('img', { name: /Temperature by model/ })
    expect(figure).toHaveAccessibleName(/Widest gap between models: 2\.0 °C/)

    const table = screen.getByRole('table', { name: /Daily low to high/ })
    expect(within(table).getByRole('rowheader', { name: 'Widest hourly gap' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open-Meteo.com' })).toBeInTheDocument()
  })

  it('keeps colour slots when swapping models, and says where a model ends', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    await screen.findByTestId('chart')
    const picker = screen.getByRole('group', { name: /Models to compare/ })
    await userEvent.click(within(picker).getByRole('checkbox', { name: /NOAA GFS/ }))
    await userEvent.click(within(picker).getByRole('checkbox', { name: /ARPEGE/ }))
    expect(within(picker).getByRole('checkbox', { name: /ARPEGE/ })).toBeChecked()
    expect(screen.getByText(/ARPEGE forecasts until Tue 15 Dec 05:00/)).toBeInTheDocument()
  })

  it('switches variable to daily precipitation totals', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    await screen.findByTestId('chart')
    await userEvent.click(screen.getByRole('radio', { name: 'Precipitation' }))
    expect(screen.getByRole('img', { name: /Daily precipitation by model/ })).toBeInTheDocument()
    expect(screen.getByRole('table', { name: /Daily total/ })).toBeInTheDocument()
  })

  it('labels out-of-date and missing run times without hiding the model', async () => {
    api.fetchModelRun.mockImplementation(async (id) => {
      if (id === 'jma') throw new WeatherServiceError('provider', 'Open-Meteo returned HTTP 404.')
      return id === 'gfs' ? run(id, START - 5 * 24 * H) : run(id)
    })
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    await screen.findByTestId('chart')
    const picker = screen.getByRole('group', { name: /Models to compare/ })
    expect(within(picker).getByText(/Out of date: run 00:00 UTC Wed 9 Dec/)).toBeInTheDocument()
    expect(within(picker).getByText('Run time not reported')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Some run times could not be loaded')
  })

  it('offers a retry when the forecasts fail', async () => {
    api.fetchModelForecast.mockRejectedValueOnce(new WeatherServiceError('network', 'Could not reach Open-Meteo.'))
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    expect(await screen.findByText('Could not reach Open-Meteo.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Try again/ }))
    expect(await screen.findByTestId('chart')).toBeInTheDocument()
  })

  it('explains that the range is not a probability', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'pick' }))
    await screen.findByTestId('chart')
    expect(screen.getByText(/It is not a\s+probability or a confidence interval/)).toBeInTheDocument()
    expect(screen.getByText(/ECMWF IFS every 3 hours/)).toBeInTheDocument()
  })
})
