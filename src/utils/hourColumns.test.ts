import { describe, expect, it } from 'vitest'
import { hourColumns } from './hourColumns'

const H = 3_600_000
const T0 = Date.UTC(2026, 11, 14, 0)
const from = (hour: number, count: number) => Array.from({ length: count }, (_, i) => new Date(T0 + (hour + i) * H))

describe('hourColumns', () => {
  it('starts at the current hour, then breaks every three local hours', () => {
    expect(hourColumns(from(7, 8), 3, 'UTC')).toEqual([
      { start: 0, end: 2, complete: true }, // 07–09
      { start: 2, end: 5, complete: true }, // 09–12
      { start: 5, end: 8, complete: true }, // 12–15
    ])
  })

  it('breaks on the local clock, not UTC', () => {
    // 07:00 UTC is 09:00 in Johannesburg: already on a break.
    expect(hourColumns(from(7, 6), 3, 'Africa/Johannesburg').map((c) => c.start)).toEqual([0, 3])
  })

  it('marks a last column cut short by the data', () => {
    expect(hourColumns(from(9, 5), 3, 'UTC').at(-1)).toEqual({ start: 3, end: 5, complete: false })
  })

  it('uses hours past the shown ones only to complete the last column', () => {
    expect(hourColumns(from(9, 6), 3, 'UTC', 4)).toEqual([
      { start: 0, end: 3, complete: true },
      { start: 3, end: 6, complete: true },
    ])
  })

  it('gives every hour its own column in the 1 h view', () => {
    expect(hourColumns(from(7, 3), 1, 'UTC')).toHaveLength(3)
    expect(hourColumns([], 3, 'UTC')).toEqual([])
  })
})
