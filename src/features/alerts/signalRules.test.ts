import { describe, expect, it } from 'vitest'
import { syntheticForecast } from '../../test/fixtures'
import type { HourlyPoint } from '../../types/weather'
import { IMPERIAL, METRIC } from '../../utils/units'
import { modelSignals } from './signalRules'

const base = syntheticForecast().hourly.slice(0, 6)
const hours = (patch: (h: HourlyPoint, i: number) => Partial<HourlyPoint>) => base.map((h, i) => ({ ...h, ...patch(h, i) }))
const byId = (list: ReturnType<typeof modelSignals>, id: string) => list.find((s) => s.id === id)!

describe('modelSignals', () => {
  it('finds thunderstorm hours by weather code and reports CAPE as context', () => {
    const s = byId(
      modelSignals(hours((_, i) => ({ weatherCode: i >= 3 ? 95 : 3, cape: i * 300 })), METRIC),
      'thunderstorm',
    )
    expect(s.status).toBe('met')
    expect(s.hours).toEqual([base[3].time, base[4].time, base[5].time])
    expect(s.detail).toBe('Highest CAPE (instability): 1,500 J/kg')
  })

  it('applies the AMS heavy-rain rate strictly above 7.6 mm/h', () => {
    const list = modelSignals(hours((_, i) => ({ precipitation: i === 0 ? 7.6 : i === 1 ? 7.7 : 0 })), METRIC)
    const s = byId(list, 'heavy-rain')
    expect(s.hours).toEqual([base[1].time])
    expect(s.rule).toBe('Hours with more than 7.6 mm of precipitation.')
    expect(s.detail).toBe('Wettest hour: 7.7 mm')
  })

  it('uses Beaufort force 8 (34 kn) for gales, in the chosen units', () => {
    const list = modelSignals(hours((_, i) => ({ windSpeed: i === 2 ? 63 : 62, windGusts: 90 })), IMPERIAL)
    const s = byId(list, 'gale')
    expect(s.hours).toEqual([base[2].time])
    expect(s.rule).toBe('Hours with a mean wind of 39 mph or more (Beaufort force 8).')
    expect(s.detail).toBe('Strongest gust: 56 mph')
  })

  it('separates "not met" from "no data", and counts missing hours', () => {
    const none = byId(modelSignals(hours(() => ({ precipitation: null })), METRIC), 'heavy-rain')
    expect(none.status).toBe('no-data')
    expect(none.detail).toBeNull()

    const partial = byId(modelSignals(hours((_, i) => ({ precipitation: i < 2 ? null : 0.2 })), METRIC), 'heavy-rain')
    expect(partial.status).toBe('not-met')
    expect(partial.missing).toBe(2)
  })
})
