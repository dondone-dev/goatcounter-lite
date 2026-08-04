import type { GoatCounterHitsRaw } from './goatcounter'
import type { TimeseriesPoint } from './types'

export function aggregateByDay(raw: GoatCounterHitsRaw): TimeseriesPoint[] {
  const byDay = new Map<string, number>()
  for (const hit of raw.hits) {
    for (const point of hit.stats ?? []) {
      byDay.set(point.day, (byDay.get(point.day) ?? 0) + point.daily)
    }
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ date, count }))
}
