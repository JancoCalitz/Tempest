import { describe, expect, it } from 'vitest'
import { DETAIL_HEIGHT, FOCUS_HEIGHT, LAYER_MIN_HEIGHT, gridBox, markerHeight } from './camera'
import { MAX_HEIGHT, MIN_HEIGHT, PLACE_HEIGHT, REGION_HEIGHT, flightDuration, rotationStep, selectionHeight, zoomStepHeight } from './camera'

describe('selectionHeight', () => {
  it('goes down to town scale for a searched place, a link or the device location', () => {
    expect(selectionHeight(16_000_000, 'search')).toBe(PLACE_HEIGHT)
    expect(selectionHeight(16_000_000, 'device')).toBe(PLACE_HEIGHT)
    expect(selectionHeight(16_000_000)).toBe(PLACE_HEIGHT)
  })

  it('only comes in to regional scale for a point picked on the globe', () => {
    expect(selectionHeight(16_000_000, 'globe')).toBe(REGION_HEIGHT)
    expect(selectionHeight(120_000, 'globe')).toBe(120_000)
  })

  it('comes closer for a suburb and closer still for an address, but not under a layer', () => {
    expect(selectionHeight(16_000_000, 'search', 'place', 'suburb')).toBe(DETAIL_HEIGHT.suburb)
    expect(selectionHeight(16_000_000, 'search', 'place', 'address')).toBe(DETAIL_HEIGHT.address)
    expect(selectionHeight(16_000_000, 'search', 'rain', 'address')).toBe(FOCUS_HEIGHT.rain)
  })

  it('pulls back out from a street to show the next town searched for', () => {
    expect(selectionHeight(DETAIL_HEIGHT.address, 'search')).toBe(PLACE_HEIGHT)
  })
})

describe('markerHeight', () => {
  it('clears the globe from far out and sits near the ground close in', () => {
    expect(markerHeight(16_000_000)).toBe(2_500)
    expect(markerHeight(3_000)).toBe(30)
    expect(markerHeight(0)).toBe(10)
    expect(markerHeight(40_000, true)).toBe(2_500)
  })
})

describe('focus', () => {
  it('stops higher for pictures that blur close up', () => {
    expect(selectionHeight(16_000_000, 'search', 'rain')).toBe(FOCUS_HEIGHT.rain)
    expect(selectionHeight(16_000_000, 'search', 'satellite')).toBe(FOCUS_HEIGHT.satellite)
    expect(FOCUS_HEIGHT.rain).toBeGreaterThan(PLACE_HEIGHT)
  })

  it('frames the forecast grid around a place, with a margin', () => {
    // Witsand's grid centres on 33° S, 21° E and spans 11 one-degree cells.
    expect(gridBox(-34.4, 20.84)).toEqual({ west: 14.5, east: 27.5, south: -39.5, north: -26.5 })
    expect(gridBox(-34.4, 20.84, 0)).toEqual({ west: 15.5, east: 26.5, south: -38.5, north: -27.5 })
  })

  it('wraps across the antimeridian', () => {
    const box = gridBox(-17.7, 178.1)
    expect(box.west).toBeGreaterThan(box.east)
  })
})

describe('flightDuration', () => {
  it('takes longer for a drop from the globe to a town', () => {
    expect(flightDuration(16_000_000, PLACE_HEIGHT)).toBeGreaterThan(flightDuration(6_000_000, 4_000_000))
  })
})

describe('zoomStepHeight', () => {
  it('halves on zoom in and doubles on zoom out', () => {
    expect(zoomStepHeight(1_000_000, 'in')).toBe(500_000)
    expect(zoomStepHeight(1_000_000, 'out')).toBe(2_000_000)
  })

  it('stays within the allowed range', () => {
    expect(zoomStepHeight(1_500, 'in')).toBe(MIN_HEIGHT)
    expect(zoomStepHeight(30_000, 'in', LAYER_MIN_HEIGHT)).toBe(LAYER_MIN_HEIGHT)
    expect(zoomStepHeight(30_000_000, 'out')).toBe(MAX_HEIGHT)
  })
})

describe('rotationStep', () => {
  it('scales with height and is bounded', () => {
    expect(rotationStep(1_000_000)).toBeLessThan(rotationStep(10_000_000))
    expect(rotationStep(100_000_000)).toBe(0.3)
    expect(rotationStep(1)).toBe(0.00001)
  })
})
