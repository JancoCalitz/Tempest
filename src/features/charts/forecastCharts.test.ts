import { describe, expect, it } from 'vitest'
import { syntheticForecast } from '../../test/fixtures'
import { IMPERIAL, METRIC } from '../../utils/units'
import { dailyCharts, hourlyCharts, uvCategory } from './forecastCharts'

type Series = { data: (number | null)[]; markArea?: { data: unknown[] }; stackStrategy?: string; lineStyle?: { type: string } }
const seriesOf = (option: unknown) => (option as { series: Series[] }).series
const axisOf = (option: unknown) => (option as { xAxis: { data: string[] } }).xAxis.data

const forecast = syntheticForecast()
const hours = forecast.hourly.slice(0, 48)
const ctx = { hours, timeZone: 'UTC', units: METRIC }

describe('hourlyCharts', () => {
  it('draws temperature and a dashed feels-like line on one axis', () => {
    const [chart] = hourlyCharts('temperature', ctx)
    const [temp, feels] = seriesOf(chart.option)
    expect(temp.data.slice(0, 3)).toEqual([10, 10.5, 11])
    expect(feels.lineStyle?.type).toBe('dashed')
    expect(chart.legend.map((l) => l.style)).toEqual(['solid', 'dashed'])
    expect(chart.description).toBe(
      'Hourly temperature for the next 48 hours, from 10 to 22 °C. Feels-like temperature is the dashed line.',
    )
  })

  it('converts to the user units', () => {
    const [chart] = hourlyCharts('temperature', { ...ctx, units: IMPERIAL })
    expect(seriesOf(chart.option)[0].data[0]).toBe(50)
    expect(chart.description).toContain('°F')
  })

  it('keeps missing hours as gaps, never zero', () => {
    const [chance] = hourlyCharts('precipitation', ctx)
    expect(seriesOf(chance.option)[0].data[0]).toBeNull()
    expect(seriesOf(chance.option)[0].data[1]).toBe(20)
  })

  it('splits different units into separate charts instead of a second axis', () => {
    const charts = hourlyCharts('precipitation', ctx)
    expect(charts.map((c) => c.title)).toEqual(['Chance of precipitation', 'Precipitation amount'])
    for (const c of charts) expect(Array.isArray((c.option as { yAxis: unknown }).yAxis)).toBe(false)
  })

  it('labels hours in the location timezone', () => {
    const [chart] = hourlyCharts('wind', { ...ctx, timeZone: 'Asia/Tokyo' })
    expect(axisOf(chart.option)[0]).toBe('Mon 14')
    expect(axisOf(chart.option)[3]).toBe('12:00')
  })

  it('uses day labels for a week of hours', () => {
    const [chart] = hourlyCharts('humidity', { ...ctx, hours: forecast.hourly.slice(0, 168) })
    expect(axisOf(chart.option)[30]).toBe('Tue 15')
    expect(chart.description).toContain('next 7 days')
  })
})

describe('dailyCharts', () => {
  it('builds floating high–low bars that also work below zero', () => {
    const cold = syntheticForecast().daily.map((d) => ({ ...d, temperatureMin: -6, temperatureMax: 2 }))
    const [chart] = dailyCharts('temperature', { days: cold, timeZone: 'UTC', units: METRIC })
    const [baseBar, span] = seriesOf(chart.option)
    expect(baseBar.data[0]).toBe(-6)
    expect(span.data[0]).toBe(8)
    expect(span.stackStrategy).toBe('all')
  })

  it('drops a day whose high or low is unknown rather than inventing a range', () => {
    const days = syntheticForecast().daily.map((d, i) => (i === 2 ? { ...d, temperatureMax: null } : d))
    const [chart] = dailyCharts('temperature', { days, timeZone: 'UTC', units: METRIC })
    expect(seriesOf(chart.option)[1].data[2]).toBeNull()
    expect(seriesOf(chart.option)[0].data[2]).toBeNull()
  })

  it('shades and describes the lower-confidence days', () => {
    const [chart] = dailyCharts('precipitation', { days: forecast.daily, timeZone: 'UTC', units: METRIC })
    expect(seriesOf(chart.option)[0].markArea?.data).toEqual([[{ xAxis: 7 }, { xAxis: 15 }]])
    expect(chart.description).toContain('Days 8 to 16 are shaded as lower confidence.')
  })

  it('omits the shading for a week or less', () => {
    const [chart] = dailyCharts('wind', { days: forecast.daily.slice(0, 7), timeZone: 'UTC', units: METRIC })
    expect(seriesOf(chart.option)[0].markArea).toBeUndefined()
  })
})

describe('uvCategory', () => {
  it.each([
    [0, 'Low'],
    [2.6, 'Moderate'],
    [6, 'High'],
    [9.4, 'Very high'],
    [11, 'Extreme'],
    [null, '—'],
  ])('%s → %s', (value, label) => {
    expect(uvCategory(value)).toBe(label)
  })
})
