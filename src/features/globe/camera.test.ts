import { describe, expect, it } from 'vitest'
import { MAX_HEIGHT, MIN_HEIGHT, REGION_HEIGHT, rotationStep, selectionHeight, zoomStepHeight } from './camera'

describe('selectionHeight', () => {
  it('zooms in to regional scale from a global view', () => {
    expect(selectionHeight(16_000_000)).toBe(REGION_HEIGHT)
  })

  it('keeps the current height when already closer', () => {
    expect(selectionHeight(120_000)).toBe(120_000)
  })
})

describe('zoomStepHeight', () => {
  it('halves on zoom in and doubles on zoom out', () => {
    expect(zoomStepHeight(1_000_000, 'in')).toBe(500_000)
    expect(zoomStepHeight(1_000_000, 'out')).toBe(2_000_000)
  })

  it('stays within the allowed range', () => {
    expect(zoomStepHeight(30_000, 'in')).toBe(MIN_HEIGHT)
    expect(zoomStepHeight(30_000_000, 'out')).toBe(MAX_HEIGHT)
  })
})

describe('rotationStep', () => {
  it('scales with height and is bounded', () => {
    expect(rotationStep(1_000_000)).toBeLessThan(rotationStep(10_000_000))
    expect(rotationStep(100_000_000)).toBe(0.3)
    expect(rotationStep(1)).toBe(0.0005)
  })
})
