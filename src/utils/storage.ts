/**
 * This browser's localStorage, or undefined where it is unavailable. Merely
 * reading window.localStorage throws a SecurityError when storage is blocked
 * (for example Safari with all cookies blocked), so it is never read directly.
 */
export function browserStorage(): Storage | undefined {
  try {
    return globalThis.localStorage ?? undefined
  } catch {
    return undefined
  }
}
