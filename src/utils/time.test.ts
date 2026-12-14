import { describe, expect, it } from 'vitest'
import { formatFrameOffset, formatLead, zoneAbbreviation } from './time'

const NOW = new Date('2026-12-14T09:20:00Z')
const at = (iso: string) => new Date(iso)

describe('formatFrameOffset', () => {
  it('counts minutes either side of now', () => {
    const now = at('2026-12-14T10:00:00Z')
    expect(formatFrameOffset(at('2026-12-14T09:58:00Z'), now)).toBe('Now')
    expect(formatFrameOffset(at('2026-12-14T09:40:00Z'), now)).toBe('20 min ago')
    expect(formatFrameOffset(at('2026-12-14T08:50:00Z'), now)).toBe('1 h 10 min ago')
    expect(formatFrameOffset(at('2026-12-14T09:00:00Z'), now)).toBe('1 h ago')
    expect(formatFrameOffset(at('2026-12-14T10:30:00Z'), now)).toBe('+30 min')
  })
})

describe('formatLead', () => {
  it('counts from the start of the current hour', () => {
    expect(formatLead(at('2026-12-14T09:00:00Z'), NOW)).toBe('Now')
    expect(formatLead(at('2026-12-14T14:00:00Z'), NOW)).toBe('+5 h')
  })

  it('switches to days past 24 hours', () => {
    expect(formatLead(at('2026-12-15T09:00:00Z'), NOW)).toBe('+1 d')
    expect(formatLead(at('2026-12-15T12:00:00Z'), NOW)).toBe('+1 d 3 h')
  })

  it('marks past times', () => {
    expect(formatLead(at('2026-12-14T07:00:00Z'), NOW)).toBe('−2 h')
  })
})

describe('zoneAbbreviation', () => {
  it('names the zone at that instant', () => {
    expect(zoneAbbreviation(NOW, 'UTC')).toBe('UTC')
    expect(zoneAbbreviation(NOW, 'Africa/Johannesburg')).toBe('GMT+2')
  })
})
