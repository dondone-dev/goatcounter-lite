import { describe, expect, it } from 'vitest'
import { createApp } from './index'
import type { SummaryResponse, TimeseriesResponse, TopPagesResponse, WorkerEnv } from './types'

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
