// Official warnings from national meteorological services. These are kept
// apart from anything Tempest derives from model forecasts.

export type WarningSourceId = 'nws' | 'eccc' | 'dwd' | 'saws'

export interface WarningSource {
  id: WarningSourceId
  /** Issuing authority, e.g. "US National Weather Service". */
  authority: string
  /** Where the source issues warnings. */
  coverage: string
  /** Official page where people should check warnings. */
  link: string
  /** Licence or attribution the source requires. */
  attribution: string
  /** Language of the warning text, when it is not English. */
  language?: string
}

/** One official alert, in the issuing service's own words. Nothing is re-graded. */
export interface OfficialAlert {
  id: string
  source: WarningSourceId
  /** Event name as issued, e.g. "Flood Advisory" or "FROST". */
  event: string
  headline: string | null
  /** The provider's own classification terms, label → value (e.g. "Severity" → "Minor"). */
  terms: { label: string; value: string }[]
  /** When the message was issued. */
  issued: Date | null
  /** When the hazard begins, if the provider states it. */
  onset: Date | null
  /** When the hazard or message ends, as the provider labels it. */
  until: Date | null
  untilLabel: string
  area: string | null
  description: string | null
  instruction: string | null
  link: string
}

/**
 * The answer from one official source that covers the place. `alerts` may be
 * empty. A place no connected source covers gets no outcomes at all, which
 * the UI must say, never treat as "no warnings".
 */
export type SourceOutcome =
  | { source: WarningSource; status: 'ok'; alerts: OfficialAlert[]; retrievedAt: Date }
  | { source: WarningSource; status: 'error'; message: string }
