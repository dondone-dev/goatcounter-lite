import type { GoatCounterBreakdownRaw } from './goatcounter'
import type { BreakdownEntry } from './types'

// Labeling an empty name/id (e.g. "direct/other" referrers) is left to the
// caller — this stays a generic shape-mapper, not GoatCounter-specific copy.
export function toBreakdown(raw: GoatCounterBreakdownRaw, limit: number): BreakdownEntry[] {
  return raw.stats.slice(0, limit).map((item) => ({
    label: item.name || item.id || '',
    count: item.count,
  }))
}
