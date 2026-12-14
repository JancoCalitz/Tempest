import { describe, expect, it } from 'vitest'
import { withTimeout } from './http'

describe('withTimeout', () => {
  it('aborts after the time limit and says it timed out', async () => {
    const t = withTimeout(undefined, 10)
    await new Promise((r) => setTimeout(r, 30))
    expect(t.signal.aborted).toBe(true)
    expect(t.timedOut()).toBe(true)
  })

  it('follows a caller cancel, which is not a timeout', () => {
    const caller = new AbortController()
    const t = withTimeout(caller.signal, 10_000)
    caller.abort()
    expect(t.signal.aborted).toBe(true)
    expect(t.timedOut()).toBe(false)
    t.done()
  })

  it('starts aborted when the caller already cancelled', () => {
    const caller = new AbortController()
    caller.abort()
    expect(withTimeout(caller.signal, 10_000).signal.aborted).toBe(true)
  })

  it('stops the timer when done', async () => {
    const t = withTimeout(undefined, 10)
    t.done()
    await new Promise((r) => setTimeout(r, 30))
    expect(t.signal.aborted).toBe(false)
  })
})
