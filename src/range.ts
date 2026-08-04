import type { DateRange } from './types'

// All boundaries are UTC calendar boundaries, not the site's local timezone —
// GoatCounter's API itself operates on the account timezone server-side for
// "day" bucketing, but takes explicit start/end instants here.
export function rangeForToday(now: Date): DateRange {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  return { start: start.toISOString(), end: now.toISOString() }
}

export function rangeForMonth(now: Date): DateRange {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  return { start: start.toISOString(), end: now.toISOString() }
}

export function rangeForDays(now: Date, days: number): DateRange {
  const start = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
  return { start: start.toISOString(), end: now.toISOString() }
}
