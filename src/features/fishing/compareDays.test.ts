import { describe, expect, it } from 'vitest'
import { compareDays, type SpotDays } from './compareDays'
import type { DaySummary } from './daySummary'

const day = (key: string, hours: number): DaySummary => {
  const start = new Date(`${key}T06:00:00Z`)
  return {
    key,
    first: start,
    status: hours ? 'within' : 'outside',
    best: hours ? { start, end: new Date(start.getTime() + hours * 3_600_000), hours } : null,
    wind: null,
    gustMax: null,
    waves: null,
    firstHigh: null,
    endsAt: null,
  }
}
const spot = (key: string, ...days: DaySummary[]): SpotDays => ({ key, days })

describe('compareDays', () => {
  it('lines days up by date and names the spot with the longest window', () => {
    const out = compareDays(
      [spot('a', day('2026-12-15', 3), day('2026-12-16', 0)), spot('b', day('2026-12-16', 5), day('2026-12-17', 2))],
      7,
    )
    expect(out.map((d) => [d.key, d.longest])).toEqual([
      ['2026-12-15', ['a']],
      ['2026-12-16', ['b']],
      ['2026-12-17', ['b']],
    ])
    expect(out[0].days[1]).toBeNull()
  })

  it('names no spot when none has a window or all are equal, and shares it between joint leaders', () => {
    const at = (...h: number[]) => compareDays(h.map((x, i) => spot(String(i), day('2026-12-15', x))), 7)[0].longest
    expect(at(0, 0)).toEqual([])
    expect(at(4, 4)).toEqual([])
    expect(at(4, 4, 2)).toEqual(['0', '1'])
  })

  it('stops at the number of days asked for', () => {
    expect(compareDays([spot('a', day('2026-12-15', 1), day('2026-12-16', 1))], 1)).toHaveLength(1)
  })
})
