import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { SYNTHETIC_START, syntheticForecast } from '../../test/fixtures'
import type { MarineHour } from '../../types/marine'
import { METRIC } from '../../utils/units'
import { DEFAULT_LIMITS, checkHour, type TideTurn } from './fishingRules'
import { SeaGrid, type GridStep } from './SeaGrid'

const H = 3_600_000
const forecast = syntheticForecast()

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
    seaLevel: 0,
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

// Daylight 06:00–18:00 in the synthetic forecast; start at 09:00.
const hours = Array.from({ length: 12 }, (_, k) => {
  const i = 9 + k
  if (i === 10) return hour(i, { wind: 40 }) // one bad hour inside the 09:00 column
  if (i === 12) return hour(i, { waveHeight: null }) // missing value
  return hour(i)
})
const checks = hours.map((h) => checkHour(h, DEFAULT_LIMITS, forecast.daily, []))
const tides: TideTurn[] = [{ kind: 'high', time: new Date(SYNTHETIC_START + 13 * H), level: 0.7 }]

function Harness({ initial = 3 as GridStep, onSelect = vi.fn() }) {
  const [step, setStep] = useState<GridStep>(initial)
  return (
    <SeaGrid
      checks={checks}
      weather={forecast.hourly}
      daily={forecast.daily}
      opinion={null}
      tides={tides}
      limits={DEFAULT_LIMITS}
      units={METRIC}
      timeZone="UTC"
      now={new Date(SYNTHETIC_START + 9 * H)}
      step={step}
      onStep={setStep}
      selected={0}
      onSelect={onSelect}
    />
  )
}

const timeButtons = () => screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'))

describe('SeaGrid', () => {
  it('shows one column per three hours by default, each marked with the worst of its hours', () => {
    render(<Harness />)
    expect(timeButtons().map((b) => b.textContent)).toEqual(['09', '12', '15', '18'])
    expect(screen.getByRole('button', { name: 'Today 09:00 to 12:00: Outside your limits' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByText('Each column’s limits mark covers every hour up to the next column')).toBeInTheDocument()
  })

  it('switches to one column per hour', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('radio', { name: '1 h' }))
    expect(timeButtons()).toHaveLength(12)
    expect(screen.getByRole('button', { name: 'Today 09:00: Within your limits' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Today 10:00: Outside your limits' })).toBeInTheDocument()
    expect(screen.queryByText('Each column’s limits mark covers every hour up to the next column')).not.toBeInTheDocument()
  })

  it('reports the picked hour', async () => {
    const onSelect = vi.fn()
    render(<Harness initial={1} onSelect={onSelect} />)
    await userEvent.click(screen.getByRole('button', { name: /^Today 11:00:/ }))
    expect(onSelect).toHaveBeenCalledWith(2)
  })

  it('says in words when a value is over the limit, and shows missing values as missing', () => {
    render(<Harness initial={1} />)
    const rows = screen.getAllByRole('row')
    const wind = rows.find((r) => within(r).queryByRole('rowheader', { name: /^Wind/ }))!
    const cells = within(wind).getAllByRole('cell')
    expect(cells[1]).toHaveTextContent('40 from SE, over your limit')
    expect(cells[1]).toHaveAttribute('data-over')
    expect(cells[0]).not.toHaveAttribute('data-over')
    const waves = rows.find((r) => within(r).queryByRole('rowheader', { name: /^Waves m/ }))!
    expect(within(waves).getAllByRole('cell')[3]).toHaveTextContent('—')
    expect(within(rows.find((r) => within(r).queryByRole('rowheader', { name: 'Your limits' }))!).getAllByRole('cell')[3]).toHaveTextContent('?')
  })

  it('marks high and low water in the hour they fall in, and labels the sky', () => {
    render(<Harness initial={1} />)
    expect(screen.getByText('High 13:00')).toBeInTheDocument()
    expect(screen.getAllByRole('img', { name: 'Partly cloudy' }).length).toBe(12)
  })

  it('marks hours that are only dark apart from hours the wind or sea rules out', () => {
    render(<Harness />)
    const row = screen.getAllByRole('row').find((r) => within(r).queryByRole('rowheader', { name: 'Your limits' }))!
    const cells = within(row).getAllByRole('cell')
    expect(cells[0]).toHaveTextContent('No')
    expect(cells[0]).toHaveAttribute('data-status', 'outside')
    expect(cells.at(-1)).toHaveTextContent('Dark')
    expect(cells.at(-1)).toHaveAttribute('data-status', 'dark')
  })
})
