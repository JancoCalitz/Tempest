import { describe, expect, it } from 'vitest'
import { MODELS } from '../../services/openMeteo'
import type { ModelForecast, ModelId, ModelSeries } from '../../types/models'
import { IMPERIAL, METRIC } from '../../utils/units'
import { SERIES } from '../compare/compareCharts'
import { buildModelComparison, type SelectedModel } from './modelCharts'

const START = Date.UTC(2026, 11, 14, 0)
const HOURS = 72

function constant(v: number | null, until = HOURS): (number | null)[] {
  return Array.from({ length: HOURS }, (_, i) => (i < until ? v : null))
}

function series(t: number, until = HOURS): ModelSeries {
  return { temperature: constant(t, until), precipitation: constant(0.5, until), windSpeed: constant(t * 2, until) }
}

function forecast(): ModelForecast {
  const empty = series(0, 0)
  return {
    gridLat: 0,
    gridLon: 0,
    timezone: 'UTC',
    timezoneAbbreviation: 'UTC',
    times: Array.from({ length: HOURS }, (_, i) => new Date(START + i * 3_600_000)),
    series: {
      ecmwf: series(10),
      gfs: series(12),
      icon: series(15),
      ukmo: empty,
      // Ends 30 hours in, like ARPEGE's shorter range.
      arpege: series(11, 30),
      jma: empty,
    } satisfies Record<ModelId, ModelSeries>,
    source: { provider: 'Open-Meteo', url: 'https://open-meteo.com/', retrievedAt: new Date(START) },
  }
}

const pick = (...ids: ModelId[]): SelectedModel[] =>
  ids.map((id, slot) => ({ info: MODELS.find((m) => m.id === id)!, slot }))
const NOW = new Date(START)

describe('buildModelComparison', () => {
  it('summarises each model by local day, with the widest gap between them', () => {
    const c = buildModelComparison('temperature', forecast(), pick('ecmwf', 'gfs', 'icon'), METRIC, NOW)
    expect(c.days).toEqual(['Mon 14 Dec', 'Tue 15 Dec', 'Wed 16 Dec'])
    expect(c.rows.map((r) => r.values[0])).toEqual(['10 to 10', '12 to 12', '15 to 15'])
    expect(c.gaps).toEqual(['5.0', '5.0', '5.0'])
    expect(c.description).toMatch(/Widest gap between models: 5\.0 °C/)
  })

  it('measures gaps in the display unit: a 5 °C gap is 9 °F', () => {
    const c = buildModelComparison('temperature', forecast(), pick('ecmwf', 'icon'), IMPERIAL, NOW)
    expect(c.unit).toBe('°F')
    expect(c.gaps[0]).toBe('9.0')
    expect(c.rows[0].values[0]).toBe('50 to 50')
  })

  it('stops the gap where a model ends, instead of shrinking to the rest', () => {
    const c = buildModelComparison('temperature', forecast(), pick('ecmwf', 'arpege'), METRIC, NOW)
    expect(c.rows[1].values).toEqual(['11 to 11', '—', '—'])
    expect(c.gaps).toEqual(['1.0', '—', '—'])
    expect(c.endings).toEqual([{ id: 'arpege', label: 'ARPEGE', ends: new Date(START + 29 * 3_600_000) }])
    expect(c.description).toMatch(/ARPEGE ends Tue 15 Dec 05:00/)
  })

  it('plots precipitation as complete daily totals', () => {
    const c = buildModelComparison('precipitation', forecast(), pick('ecmwf', 'arpege'), METRIC, NOW)
    expect(c.rows[0].values).toEqual(['12.0', '12.0', '12.0'])
    // ARPEGE's second day is partial, so it has no total, not a smaller one.
    expect(c.rows[1].values).toEqual(['12.0', '—', '—'])
    expect(c.gapTitle).toBe('Gap between daily totals')
  })

  it('keeps each model on its own colour slot and adds a band key', () => {
    const selected: SelectedModel[] = [{ info: MODELS[2], slot: 1 }]
    const one = buildModelComparison('windSpeed', forecast(), selected, METRIC, NOW)
    expect(one.legend).toEqual([{ label: 'DWD ICON', color: SERIES[1].color, style: 'dashed' }])
    expect(one.gaps.every((g) => g === '—')).toBe(true)

    const two = buildModelComparison('windSpeed', forecast(), pick('ecmwf', 'gfs'), METRIC, NOW)
    expect(two.legend.map((l) => l.label)).toEqual(['ECMWF IFS', 'NOAA GFS', 'Range between models'])
  })

  it('starts the hourly chart at the current hour', () => {
    const later = new Date(START + 5.5 * 3_600_000)
    const c = buildModelComparison('temperature', forecast(), pick('ecmwf', 'gfs'), METRIC, later)
    const x = c.option.xAxis as { data: string[] }
    expect(x.data).toHaveLength(HOURS - 5)
  })
})
