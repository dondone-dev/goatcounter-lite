import type { SiteConfig } from './types'

const API_VERSION = 'v0'

function apiBase(code: string): string {
  return `https://${code}.goatcounter.com/api/${API_VERSION}`
}

// Best-effort shape based on GoatCounter's public API docs
// (https://www.goatcounter.com/help/api) at the time of writing.
// Verify against a live response before relying on a new field —
// GoatCounter does not version this payload per-field.
export interface GoatCounterTotalRaw {
  total: number
  total_events: number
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
    path: string
    title: string | null
    count: number
    stats?: Array<{ day: string; daily: number }>
  }>
}

export async function fetchHits(
  site: SiteConfig,
  start: string,
  end: string,
  limit: number
): Promise<GoatCounterHitsRaw> {
  const url = `${apiBase(site.code)}/stats/hits?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}&limit=${limit}&daily=true`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${site.token}` },
  })
  if (!res.ok) {
    throw new Error(`goatcounter ${res.status}: ${await res.text()}`)
  }
  return res.json()
}
