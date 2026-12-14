import { describe, expect, it } from 'vitest'
import { IMPERIAL, METRIC } from '../utils/units'
import { UNITS_STORAGE_KEY, loadUnits, saveUnits } from './unitsStorage'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial }
  return {
    data,
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v
    },
  }
}

describe('unit preference storage', () => {
  it('defaults to metric when nothing is stored', () => {
    expect(loadUnits(memoryStorage())).toEqual(METRIC)
  })

  it('round-trips saved preferences', () => {
    const s = memoryStorage()
    saveUnits(IMPERIAL, s)
    expect(loadUnits(s)).toEqual(IMPERIAL)
  })

  it('repairs invalid or partial values field by field', () => {
    const s = memoryStorage({ [UNITS_STORAGE_KEY]: JSON.stringify({ temperature: 'f', wind: 'furlongs' }) })
    expect(loadUnits(s)).toEqual({ ...METRIC, temperature: 'f' })
  })

  it('survives corrupt JSON and blocked storage', () => {
    expect(loadUnits(memoryStorage({ [UNITS_STORAGE_KEY]: '{oops' }))).toEqual(METRIC)
    const blocked = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
    expect(loadUnits(blocked)).toEqual(METRIC)
    expect(() => saveUnits(METRIC, blocked)).not.toThrow()
  })
})
