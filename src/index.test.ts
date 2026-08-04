import { describe, expect, it } from 'vitest'
import { createApp } from './index'
import type {
  BreakdownResponse,
  SummaryResponse,
  TimeseriesResponse,
  TopPagesResponse,
  WorkerEnv,
} from './types'

const env: WorkerEnv = {
  GC_SITES: JSON.stringify([{ key: 'dongdong', code: 'dongdong', token: 'test-token' }]),
  CACHE_TTL_SECONDS: '300',
  ALLOWED_ORIGINS: 'https://blog.yasking.org',
}

describe('GET /health', () => {
  it('returns ok', async () => {
    const app = createApp()
    const res = await app.request('/health', {}, env)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, service: 'goatcounter-lite' })
  })
})

describe('GET /:site/summary', () => {
  it('returns 404 for an unregistered site', async () => {
    const app = createApp()
    const res = await app.request('/nope/summary', {}, env)
    expect(res.status).toBe(404)
  })

  it('maps the GoatCounter total response', async () => {
    const app = createApp({
      fetchTotal: async () => ({ total: 42, total_events: 5, total_utc: 43, stats: [] }),
    })
    const res = await app.request('/dongdong/summary?days=7', {}, env)
    expect(res.status).toBe(200)
    const body = (await res.json()) as SummaryResponse
    expect(body.site).toBe('dongdong')
    expect(body.total).toBe(42)
    expect(body.totalEvents).toBe(5)
  })

  it('range=today requests a start/end pinned to the current UTC day', async () => {
    let seenStart: string | undefined
    const app = createApp({
      fetchTotal: async (_site, start) => {
        seenStart = start
        return { total: 1, total_events: 0, total_utc: 1, stats: [] }
      },
    })
    const res = await app.request('/dongdong/summary?range=today', {}, env)
    expect(res.status).toBe(200)
    expect(seenStart).toMatch(/T00:00:00\.000Z$/)
  })

  it('range=month requests a start pinned to the 1st of the current UTC month', async () => {
    let seenStart: string | undefined
    const app = createApp({
      fetchTotal: async (_site, start) => {
        seenStart = start
        return { total: 1, total_events: 0, total_utc: 1, stats: [] }
      },
    })
    const res = await app.request('/dongdong/summary?range=month', {}, env)
    expect(res.status).toBe(200)
    expect(seenStart).toMatch(/^\d{4}-\d{2}-01T00:00:00\.000Z$/)
  })

  it('range=all anchors the start at the site creation date via /api/v0/me', async () => {
    const app = createApp({
      fetchMe: async () => ({ user: { created_at: '2026-02-11T00:58:56.646233Z' } }),
      fetchTotal: async () => ({
        total: 999,
        total_events: 0,
        total_utc: 999,
        stats: [],
      }),
    })
    const res = await app.request('/dongdong/summary?range=all', {}, env)
    expect(res.status).toBe(200)
    const body = (await res.json()) as SummaryResponse
    expect(body.range.start).toBe('2026-02-11T00:58:56.646233Z')
    expect(body.total).toBe(999)
  })
})

describe('GET /:site/timeseries', () => {
  it('maps stats.total.stats into a date/count series, in the order GoatCounter returns', async () => {
    const app = createApp({
      fetchTotal: async () => ({
        total: 3,
        total_events: 0,
        total_utc: 3,
        stats: [
          { day: '2026-08-01', hourly: new Array(24).fill(0), daily: 2 },
          { day: '2026-08-02', hourly: new Array(24).fill(0), daily: 1 },
        ],
      }),
    })
    const res = await app.request('/dongdong/timeseries?days=7', {}, env)
    expect(res.status).toBe(200)
    const body = (await res.json()) as TimeseriesResponse
    expect(body.series).toEqual([
      { date: '2026-08-01', count: 2 },
      { date: '2026-08-02', count: 1 },
    ])
  })
})

describe('GET /:site/top-pages', () => {
  it('maps hits (already sorted by GoatCounter) into path/title/count, capped to limit', async () => {
    const app = createApp({
      fetchHits: async () => ({
        hits: [
          {
            count: 10,
            path_id: 1,
            path: '/a',
            event: false,
            title: 'A',
            max: 2,
            stats: [],
          },
          {
            count: 5,
            path_id: 2,
            path: '/b',
            event: false,
            title: 'B',
            max: 1,
            stats: [],
          },
        ],
        total: 2,
        more: false,
      }),
    })
    const res = await app.request('/dongdong/top-pages?limit=1', {}, env)
    expect(res.status).toBe(200)
    const body = (await res.json()) as TopPagesResponse
    expect(body.pages).toEqual([{ path: '/a', title: 'A', count: 10 }])
  })
})

describe('GET /:site/breakdown/:kind', () => {
  it('returns 400 for a kind GoatCounter does not support', async () => {
    const app = createApp()
    const res = await app.request('/dongdong/breakdown/nope', {}, env)
    expect(res.status).toBe(400)
  })

  it('returns 404 for an unregistered site before validating kind', async () => {
    const app = createApp()
    const res = await app.request('/nope/breakdown/browsers', {}, env)
    expect(res.status).toBe(404)
  })

  it('maps a valid kind (e.g. browsers) into label/count items', async () => {
    let seenKind: string | undefined
    const app = createApp({
      fetchBreakdown: async (_site, kind) => {
        seenKind = kind
        return {
          stats: [
            { id: 'Chrome', name: 'Chrome', count: 2405 },
            { name: '', count: 24 },
          ],
          more: false,
        }
      },
    })
    const res = await app.request('/dongdong/breakdown/browsers?days=30&limit=5', {}, env)
    expect(res.status).toBe(200)
    expect(seenKind).toBe('browsers')
    const body = (await res.json()) as BreakdownResponse
    expect(body.kind).toBe('browsers')
    expect(body.items).toEqual([
      { label: 'Chrome', count: 2405 },
      { label: '', count: 24 },
    ])
  })
})
