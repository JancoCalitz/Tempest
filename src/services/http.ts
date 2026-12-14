/**
 * A signal that aborts when the caller cancels or when `ms` pass, whichever
 * comes first. Written by hand because AbortSignal.any needs Safari 17.4,
 * newer than the browsers Tempest supports. Call done() when the request ends.
 */
export function withTimeout(signal: AbortSignal | undefined, ms: number) {
  const controller = new AbortController()
  let timedOut = false
  const onAbort = () => controller.abort()
  if (signal?.aborted) controller.abort()
  else signal?.addEventListener('abort', onAbort, { once: true })
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, ms)
  return {
    signal: controller.signal,
    /** True when the time limit, not the caller, ended the request. */
    timedOut: () => timedOut && !signal?.aborted,
    done: () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    },
  }
}

export function abortError(): DOMException {
  return new DOMException('The request was cancelled.', 'AbortError')
}
