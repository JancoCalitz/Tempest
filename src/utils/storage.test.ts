import { afterEach, describe, expect, it, vi } from 'vitest'
import { browserStorage } from './storage'

describe('browserStorage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('returns localStorage where it is available', () => {
    expect(browserStorage()).toBe(localStorage)
  })

  it('returns undefined instead of throwing when storage is blocked', () => {
    vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    expect(browserStorage()).toBeUndefined()
  })
})
