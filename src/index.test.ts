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
      fetchTotal: async () => ({ total: 42, total_events: 5 }),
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
  it('aggregates per-page daily hits into a single series', async () => {
    const app = createApp({
      fetchHits: async () => ({
        hits: [
          {
            path: '/a',
            title: 'A',
            count: 3,
            stats: [
              { day: '2026-08-01', daily: 2 },
              { day: '2026-08-02', daily: 1 },
            ],
          },
          {
            path: '/b',
            title: 'B',
            count: 1,
            stats: [{ day: '2026-08-01', daily: 1 }],
          },
        ],
      }),
    })
    const res = await app.request('/dongdong/timeseries?days=7', {}, env)
    expect(res.status).toBe(200)
    const body = (await res.json()) as TimeseriesResponse
    expect(body.series).toEqual([
      { date: '2026-08-01', count: 3 },
      { date: '2026-08-02', count: 1 },
    ])
  })
})

describe('GET /:site/top-pages', () => {
  it('returns pages sorted by whatever order GoatCounter provides, capped to limit', async () => {
    const app = createApp({
      fetchHits: async () => ({
        hits: [
          { path: '/a', title: 'A', count: 10 },
          { path: '/b', title: 'B', count: 5 },
        ],
      }),
    })
    const res = await app.request('/dongdong/top-pages?limit=1', {}, env)
    expect(res.status).toBe(200)
    const body = (await res.json()) as TopPagesResponse
    expect(body.pages).toEqual([{ path: '/a', title: 'A', count: 10 }])
  })
})
