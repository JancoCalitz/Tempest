/**
 * Which base imagery the globe is showing, and why. Surfaced in the UI so a
 * low-resolution fallback is never mistaken for the intended imagery.
 */
export type ImageryStatus =
  | { kind: 'loading' }
  | { kind: 'ion' }
  | { kind: 'fallback'; reason: 'no-token' | 'ion-error' }

export function imageryNote(status: ImageryStatus): string | null {
  if (status.kind !== 'fallback') return null
  const why =
    status.reason === 'no-token'
      ? 'no Cesium ion token is configured'
      : 'Cesium ion did not accept the request'
  return `Low-resolution base map (Natural Earth II): ${why}.`
}

/** Reads the optional ion token; blank or whitespace counts as absent. */
export function readIonToken(raw: string | undefined): string | null {
  const token = raw?.trim()
  return token ? token : null
}
