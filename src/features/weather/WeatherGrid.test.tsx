import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { SYNTHETIC_START, syntheticForecast } from '../../test/fixtures'
import { METRIC } from '../../utils/units'
import { DailyOutlook } from './DailyOutlook'
import { WeatherGrid } from './WeatherGrid'

const H = 3_600_000
const now = new Date(SYNTHETIC_START)

function rowCells(name: RegExp) {
  const header = screen.getByRole('rowheader', { name })
  return within(header.closest('tr')!).getAllByRole('cell').map((c) => c.textContent)
}

describe('WeatherGrid', () => {
  it('adds rain up over each 3 h column and keeps a missing hour missing', async () => {
    const f = syntheticForecast()
    const hours = f.hourly.slice(0, 6).map((h, i) => ({
      ...h,
      precipitation: i === 4 ? null : 0.4,
      precipitationProbability: [10, 30, 20, 5, 5, 5][i],
    }))
    render(<WeatherGrid heading="Next hours" hours={hours} daily={f.daily} units={METRIC} timeZone="UTC" now={now} />)

    // 00–03: 1.2 mm in total; 03–06 has an hour without a value, so no total.
    expect(rowCells(/^Rain mm/)).toEqual(['1.2', '—'])
    // The chance is the highest of the three hours, not an average.
    expect(rowCells(/^Rain chance/)).toEqual(['30', '5'])

    await userEvent.click(screen.getByRole('radio', { name: '1 h' }))
    expect(rowCells(/^Rain mm/)).toEqual(['0.4', '0.4', '0.4', '0.4', '—', '0.4'])
  })

  it('gives no 3 h total when the column runs past the data', () => {
    const f = syntheticForecast()
    const hours = f.hourly.slice(0, 5).map((h) => ({ ...h, precipitation: 0.4, precipitationProbability: 10 }))
    render(<WeatherGrid heading="Next hours" hours={hours} daily={f.daily} units={METRIC} timeZone="UTC" now={now} />)
    expect(rowCells(/^Rain mm/)).toEqual(['1.2', '—'])
    expect(rowCells(/^Rain chance/)).toEqual(['10', '—'])
  })

  it('uses hours past the last shown one for its total', () => {
    const f = syntheticForecast()
    const hours = f.hourly.slice(0, 6).map((h) => ({ ...h, precipitation: 0.4 }))
    render(<WeatherGrid heading="Next hours" hours={hours} show={4} daily={f.daily} units={METRIC} timeZone="UTC" now={now} />)
    expect(rowCells(/^Rain mm/)).toEqual(['1.2', '1.2'])
  })

  it('says so when there are no hours', () => {
    const f = syntheticForecast()
    render(<WeatherGrid heading="Next hours" hours={[]} daily={f.daily} units={METRIC} timeZone="UTC" now={now} />)
    expect(screen.getByText('No forecast hours to show.')).toBeInTheDocument()
  })
})

describe('DailyOutlook', () => {
  it('draws every day on one temperature scale, with the numbers beside the bar', () => {
    const f = syntheticForecast()
    const days = f.daily.slice(0, 2).map((d, i) => ({ ...d, temperatureMin: i ? 15 : 5, temperatureMax: i ? 25 : 15 }))
    render(<DailyOutlook days={days} units={METRIC} timeZone="UTC" now={new Date(SYNTHETIC_START + 9 * H)} />)

    const items = within(screen.getByRole('list', { name: 'Day by day' })).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(within(items[0]).getByText('Today')).toBeInTheDocument()
    expect(items[0]).toHaveTextContent('Low 5 °C')
    expect(items[1]).toHaveTextContent('25 °C')
    expect(screen.queryByRole('list', { name: 'Days with lower confidence' })).not.toBeInTheDocument()
  })

  it('says so when there are no days', () => {
    render(<DailyOutlook days={[]} units={METRIC} timeZone="UTC" now={now} />)
    expect(screen.getByText('No days in this forecast.')).toBeInTheDocument()
  })
})
