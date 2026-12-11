import type { SiteConfig } from './types'

const API_VERSION = 'v0'

function apiBase(code: string): string {
  return `https://${code}.goatcounter.com/api/${API_VERSION}`
}

// Confirmed against a live GoatCounter site on 2026-08-04 (API key with
// "Record pageviews", "Read statistics", "Read sites" permissions).
export interface GoatCounterDayStat {
  day: string
  hourly: number[]
  daily: number
  weekly?: number
  monthly?: number
}

export interface GoatCounterTotalRaw {
  total: number
  total_events: number
  total_utc: number
  stats: GoatCounterDayStat[]
}

export async function fetchTotal(
  site: SiteConfig,
  start: string,
  end: string
): Promise<GoatCounterTotalRaw> {
  const url = `${apiBase(site.code)}/stats/total?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${site.token}` },
  })
  if (!res.ok) {
    throw new Error(`goatcounter ${res.status}: ${await res.text()}`)
  }
  return res.json()
}

export interface GoatCounterHitsRaw {
  hits: Array<{
    count: number
    path_id: number
    path: string
    event: boolean
    title: string
    max: number
    stats: GoatCounterDayStat[]
  }>
  total: number
  more: boolean
}

// GoatCounter returns hits pre-sorted by count descending; no client-side
// sort needed. There is no separate /api/v0/sites list endpoint — a
// token's own site is confirmed via /api/v0/me instead.
export async function fetchHits(
  site: SiteConfig,
  start: string,
  end: string,
  limit: number,
  includePaths?: readonly string[]
): Promise<GoatCounterHitsRaw> {
  let url = `${apiBase(site.code)}/stats/hits?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}&limit=${limit}`
  // Select exact names supplied by the caller, including aliases and languages.
  if (includePaths?.length) {
    url += `&path_by_name=true&include_paths=${encodeURIComponent(includePaths.join(','))}`
  }
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${site.token}` },
  })
  if (!res.ok) {
    throw new Error(`goatcounter ${res.status}: ${await res.text()}`)
  }
  return res.json()
}

// GoatCounter's toprefs/browsers/systems/locations/sizes endpoints all share
// this shape. Confirmed against a live site on 2026-08-04: `name` is blank
// for "other/direct" referrers, unknown browsers, and always for `sizes`
// (whose `id` — phone/tablet/desktop/desktophd/unknown — is the real label).
export const BREAKDOWN_KINDS = ['toprefs', 'browsers', 'systems', 'locations', 'sizes'] as const
export type BreakdownKind = (typeof BREAKDOWN_KINDS)[number]

export interface GoatCounterBreakdownItem {
  id?: string
  name: string
  count: number
  ref_scheme?: string
}

export interface GoatCounterBreakdownRaw {
  stats: GoatCounterBreakdownItem[]
  more: boolean
}

export async function fetchBreakdown(
  site: SiteConfig,
  kind: BreakdownKind,
  start: string,
  end: string,
  limit: number
): Promise<GoatCounterBreakdownRaw> {
  const url = `${apiBase(site.code)}/stats/${kind}?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}&limit=${limit}`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${site.token}` },
  })
  if (!res.ok) {
    throw new Error(`goatcounter ${res.status}: ${await res.text()}`)
  }
  return res.json()
}

export interface GoatCounterMeRaw {
  user: {
    created_at: string
  }
}

// Used to anchor an "all time" range at when GoatCounter actually started
// recording this site, rather than guessing an arbitrarily early start date.
export async function fetchMe(site: SiteConfig): Promise<GoatCounterMeRaw> {
  const url = `${apiBase(site.code)}/me`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${site.token}` },
  })
  if (!res.ok) {
    throw new Error(`goatcounter ${res.status}: ${await res.text()}`)
  }
  return res.json()
}
