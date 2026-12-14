import { describe, expect, it } from 'vitest'
import { syntheticForecast } from '../../test/fixtures'
import { IMPERIAL, METRIC } from '../../utils/units'
import { COMPARE_DAYS, SERIES, buildComparison, dayHeading } from './compareCharts'

type Series = { name: string; data: (number | null)[]; lineStyle: { type: string; color: string }; endLabel: { show: boolean } }
const seriesOf = (o: unknown) => (o as { series: Series[] }).series

const warm = syntheticForecast()
const cold = syntheticForecast({
  daily: syntheticForecast().daily.map((d, i) => ({ ...d, temperatureMax: i === 3 ? null : -4, precipitationSum: 0 })),
})
const places = [
  { key: 'a', label: 'Lisbon', forecast: warm },
  { key: 'b', label: 'Tromsø', forecast: cold },
]

describe('buildComparison', () => {
  it('gives each place its own colour, line style and end label', () => {
    const c = buildComparison('high', places, METRIC)
    const [a, b] = seriesOf(c.option)
    expect(a.name).toBe('Lisbon')
    expect(a.lineStyle).toMatchObject({ type: SERIES[0].line, color: SERIES[0].color })
    expect(b.lineStyle).toMatchObject({ type: SERIES[1].line, color: SERIES[1].color })
    expect(a.endLabel.show).toBe(true)
    expect(c.legend.map((l) => l.style)).toEqual(['solid', 'dashed'])
  })

  it('covers the near-term week and keeps missing days as gaps', () => {
    const c = buildComparison('high', places, METRIC)
    expect(c.days).toHaveLength(COMPARE_DAYS)
    expect(seriesOf(c.option)[1].data[3]).toBeNull()
    expect(c.rows[1].values[3]).toBe('—')
    expect(c.rows[1].values[0]).toBe('-4 °C')
  })

  it('converts units and describes each place', () => {
    const c = buildComparison('high', places, IMPERIAL)
    expect(seriesOf(c.option)[0].data[0]).toBe(68)
    expect(c.description).toBe('Daily high over the next 7 days for 2 places: Lisbon 68 to 68 °F; Tromsø 25 to 25 °F.')
  })

  it('writes a readable minus sign in descriptions', () => {
    expect(buildComparison('high', places, METRIC).description).toContain('Tromsø −4 to −4 °C')
  })

  it('starts precipitation at zero', () => {
    const c = buildComparison('precipitation', places, METRIC)
    expect((c.option as { yAxis: { min: number } }).yAxis.min).toBe(0)
  })
})

describe('dayHeading', () => {
  it('names the first two days', () => {
    expect([0, 1, 2].map(dayHeading)).toEqual(['Today', 'Tomorrow', 'Day 3'])
  })
})
