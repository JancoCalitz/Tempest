import { describe, expect, it } from 'vitest'
import { IMPERIAL, METRIC } from '../../utils/units'
import { GRID_LAYERS, IMAGE_LAYERS, LAYERS, gridLayer } from './layerCatalog'
import { bandIndex, bandLabel, formatEdge } from './scale'

const temperature = gridLayer('temperature')!
const precipitation = gridLayer('precipitation')!

describe('layer catalogue', () => {
  it('only offers grid layers that are model forecasts with a source', () => {
    for (const layer of GRID_LAYERS) {
      expect(layer.kind).toBe('model-forecast')
      expect(layer.source.provider).toBe('Open-Meteo.com')
    }
  })

  it('only offers observed layers as provider imagery, never from the forecast grid', () => {
    const observed = LAYERS.filter((l) => l.kind === 'observation')
    expect(observed.map((l) => l.id)).toEqual(['rain-now', 'satellite'])
    expect(observed.every((l) => l.status === 'imagery' && l.source.provider === 'LibreWXR')).toBe(true)
  })

  it('has contiguous scales with no gaps or overlaps', () => {
    for (const scale of [...GRID_LAYERS.map((l) => l.scale), ...IMAGE_LAYERS.flatMap((l) => (l.scale ? [l.scale] : []))]) {
      expect(scale[0].min).toBeNull()
      expect(scale.at(-1)!.max).toBeNull()
      for (let i = 1; i < scale.length; i++) expect(scale[i].min).toBe(scale[i - 1].max)
    }
  })
})

describe('bandIndex', () => {
  it('treats band minimums as inclusive and maximums as exclusive', () => {
    expect(bandIndex(temperature.scale, -5)).toBe(4)
    expect(bandIndex(temperature.scale, 4.9)).toBe(4)
    expect(bandIndex(temperature.scale, 5)).toBe(5)
  })

  it('covers the open ends', () => {
    expect(bandIndex(temperature.scale, -60)).toBe(0)
    expect(bandIndex(temperature.scale, 52)).toBe(temperature.scale.length - 1)
  })

  it('returns -1 for missing values instead of treating them as zero', () => {
    expect(bandIndex(precipitation.scale, null)).toBe(-1)
    expect(bandIndex(precipitation.scale, Number.NaN)).toBe(-1)
    expect(bandIndex(precipitation.scale, 0)).toBe(0)
  })
})

describe('legend labels', () => {
  it('labels bands in metric', () => {
    expect(bandLabel(temperature.scale[0], 'temperature', METRIC)).toBe('Below −35 °C')
    expect(bandLabel(temperature.scale[6], 'temperature', METRIC)).toBe('15 to 25 °C')
    expect(bandLabel(temperature.scale.at(-1)!, 'temperature', METRIC)).toBe('35 °C and above')
  })

  it('converts edges to the user units', () => {
    expect(bandLabel(temperature.scale[6], 'temperature', IMPERIAL)).toBe('59 to 77 °F')
    expect(formatEdge('precipitation', 0.1, IMPERIAL)).toBe('0.004')
    expect(bandLabel(precipitation.scale[0], 'precipitation', METRIC)).toBe('Below 0.1 mm')
  })

  it('writes percentages without a space', () => {
    expect(bandLabel(gridLayer('cloud-cover')!.scale[1], 'percent', METRIC)).toBe('25 to 50%')
  })

  it('writes a unitless index without a unit, at SPC’s reading points', () => {
    const hail = gridLayer('hail')!
    expect(hail.scale.map((b) => bandLabel(b, 'index', IMPERIAL))).toEqual([
      'Below 0.5',
      '0.5 to 1',
      '1 to 2',
      '2 to 4',
      '4 and above',
    ])
    expect(hail.caveat).toMatch(/not a forecast that hail will fall/)
  })
})
