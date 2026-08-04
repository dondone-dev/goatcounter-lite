import type { GoatCounterHitsRaw } from './goatcounter'
import type { TopPage } from './types'

// GoatCounter returns hits pre-sorted by count descending; this only
// applies the response-shaping and the limit, no re-sorting.
export function toTopPages(raw: GoatCounterHitsRaw, limit: number): TopPage[] {
  return raw.hits
    .slice(0, limit)
    .map((hit) => ({ path: hit.path, title: hit.title, count: hit.count }))
}
