import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { parseHash, routeHref } from './routes'
import { useHashRoute } from './useHashRoute'

describe('parseHash', () => {
  it.each([
    ['#/radar', 'radar'],
    ['#radar', 'radar'],
    ['#/LAB', 'lab'],
    ['#/insights/2024', 'insights'],
    ['#/forecasts?place=1', 'forecasts'],
  ])('parses %s as %s', (hash, expected) => {
    expect(parseHash(hash)).toBe(expected)
  })

  it.each(['', '#', '#/', '#/unknown', '#/../radar'])('falls back to explore for %j', (hash) => {
    expect(parseHash(hash)).toBe('explore')
  })

  it('builds hrefs that round-trip', () => {
    expect(parseHash(routeHref('lab'))).toBe('lab')
  })
})

describe('useHashRoute', () => {
  afterEach(() => {
    window.location.hash = ''
  })

  it('follows hash changes and navigates', async () => {
    const { result } = renderHook(() => useHashRoute())
    expect(result.current[0]).toBe('explore')

    act(() => result.current[1]('radar'))
    await act(async () => {
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })

    expect(window.location.hash).toBe('#/radar')
    expect(result.current[0]).toBe('radar')
  })
})
