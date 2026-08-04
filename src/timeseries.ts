import type { GoatCounterTotalRaw } from './goatcounter'
import type { TimeseriesPoint } from './types'

// GoatCounter's /stats/total already returns one entry per day, in
// chronological order — no per-page aggregation needed.
export function toSeries(raw: GoatCounterTotalRaw): TimeseriesPoint[] {
  return raw.stats.map((s) => ({ date: s.day, count: s.daily }))
}
