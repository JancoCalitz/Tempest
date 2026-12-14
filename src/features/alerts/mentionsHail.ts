import type { OfficialAlert } from '../../types/warnings'

/** The warning's own text names hail (English or German); Tempest adds nothing it does not say. */
export function mentionsHail(alert: OfficialAlert): boolean {
  return [alert.event, alert.headline, alert.description, alert.instruction].some((t) => t && /\b(hail|hagel)/i.test(t))
}
