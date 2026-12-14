import { describe, expect, it } from 'vitest'
import { REGION_HEIGHT, selectionHeight } from './camera'

describe('selectionHeight', () => {
  it('zooms in to regional scale from a global view', () => {
    expect(selectionHeight(16_000_000)).toBe(REGION_HEIGHT)
  })

  it('keeps the current height when already closer', () => {
    expect(selectionHeight(120_000)).toBe(120_000)
  })
})
