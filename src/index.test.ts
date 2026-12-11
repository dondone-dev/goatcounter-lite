import type { Hono } from 'hono'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, type AppDeps } from './index'
import type { GoatCounterHitsRaw } from './goatcounter'
import type {
  PageViewsResponse,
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

describe('POST /:site/page-views', () => {
  const createdAt = '2005-02-11T00:58:56.646233Z'
  const hit = (path: string, count = 1): GoatCounterHitsRaw['hits'][number] => ({
    path_id: 1, path, title: `Title ${path}`, count, event: false, max: 1, stats: [],
  })
  const batch = (hits: GoatCounterHitsRaw['hits']): GoatCounterHitsRaw => ({
    hits, total: hits.length, more: false,
  })
  const fetchMe = async () => ({ user: { created_at: createdAt } })
  const post = (app: Hono<{ Bindings: WorkerEnv }>, body: unknown, site = 'dongdong') =>
    app.request(`/${site}/page-views`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://blog.yasking.org' },
      body: JSON.stringify(body),
    }, env)

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('returns every exact alias and language name, without ranking, merging or events', async () => {
    const paths = ['/a/文章', '/en/a/article', '/fr/a/article'].flatMap((canonical) =>
      [canonical, `${canonical}.html`, `${canonical}/`, `${canonical}.html/`])
    const hits = paths.map((path, i) => hit(path, [240, 600, 50, 24][i % 4]!))
    hits[0]!.title = ''
    const event = { ...hit('/event', 9000), event: true }
    const app = createApp({
      fetchMe,
      fetchHits: async () => batch([...hits, event].reverse()),
    })
    const res = await post(app, { paths: [...paths, '/event'] })
    expect(res.status).toBe(200)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://blog.yasking.org')
    expect(res.headers.get('Cache-Control')).toBeNull()
    const body = await res.json() as PageViewsResponse
    expect(body.site).toBe('dongdong')
    expect(body.pages).toEqual([...hits].reverse().map(({ path, title, count }) => ({ path, title, count })))
    expect(body.pages.filter((page) => paths.slice(0, 4).includes(page.path))
      .reduce((total, page) => total + page.count, 0)).toBe(914)
  })

  it('pins the end before /me and reuses the exact first-batch end across requests', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-11T12:00:00.000Z'))
    const ranges: Array<{ start: string; end: string }> = []
    const app = createApp({
      fetchMe: async () => {
        vi.advanceTimersByTime(1000)
        return fetchMe()
      },
      fetchHits: async (site, start, end, limit, paths) => {
        expect(site).toEqual({ key: 'dongdong', code: 'dongdong', token: 'test-token' })
        expect(limit).toBe(100)
        expect(paths).toEqual(['/a'])
        ranges.push({ start, end })
        vi.advanceTimersByTime(1000)
        return batch([hit('/a')])
      },
    })
    const first = await (await post(app, { paths: ['/a'] })).json() as PageViewsResponse
    expect(first.range).toEqual({ start: createdAt, end: '2026-12-11T12:00:00.000Z' })
    const second = await (await post(app, { paths: ['/a'], end: first.range.end })).json() as PageViewsResponse
    expect(second.range).toEqual(first.range)
    expect(ranges).toEqual([first.range, first.range])
  })

  it('preserves explicit timezone offsets and fractional precision unchanged', async () => {
    const end = '2026-12-11T20:00:00.123456+08:00'
    const fetchHits = vi.fn<AppDeps['fetchHits']>(async () => batch([]))
    const app = createApp({ fetchMe, fetchHits })
    const res = await post(app, { paths: ['/a'], end })
    expect(res.status).toBe(200)
    expect((await res.json() as PageViewsResponse).range).toEqual({ start: createdAt, end })
    expect(fetchHits.mock.calls[0]![2]).toBe(end)
  })

  it('deduplicates names in first-occurrence order and preserves literal punctuation', async () => {
    const paths = ['/en/a/quote" & plus+%20', '/a/文章.html/', '/']
    const fetchHits = vi.fn<AppDeps['fetchHits']>(async () => batch(paths.map((path) => hit(path))))
    const app = createApp({ fetchMe, fetchHits })
    const res = await post(app, { paths: [paths[0], paths[1], paths[0], paths[2], paths[1]] })
    expect(res.status).toBe(200)
    expect(fetchHits.mock.calls[0]![4]).toEqual(paths)
    expect((await res.json() as PageViewsResponse).pages.map((page) => page.path)).toEqual(paths)
  })

  it('accepts 100 selected paths without applying a top-N cap', async () => {
    const paths = Array.from({ length: 100 }, (_, i) => `/a/${i}`)
    const app = createApp({
      fetchMe,
      fetchHits: async (_site, _start, _end, limit, selected) => {
        expect(limit).toBe(100)
        expect(selected).toEqual(paths)
        return batch(paths.map((path, i) => hit(path, i)))
      },
    })
    const res = await post(app, { paths })
    expect(res.status).toBe(200)
    expect((await res.json() as PageViewsResponse).pages)
      .toEqual(paths.map((path, count) => ({ path, title: `Title ${path}`, count })))
  })

  it.each([{ hits: [] }, { hits: [hit('/zero', 0)] }])('allows absent statistics and explicit zero counts: %j', async ({ hits }) => {
    const app = createApp({ fetchMe, fetchHits: async () => batch(hits) })
    const res = await post(app, { paths: ['/missing', '/zero'] })
    expect(res.status).toBe(200)
    expect((await res.json() as PageViewsResponse).pages)
      .toEqual(hits.map(({ path, title, count }) => ({ path, title, count })))
  })

  it('accepts the path length and encoded query bounds, including encoded separators', async () => {
    const app = createApp({ fetchMe, fetchHits: async () => batch([]) })
    expect((await post(app, { paths: [`/${'x'.repeat(2047)}`] })).status).toBe(200)
    const paths = [`/a${'x'.repeat(1997)}`, `/b${'x'.repeat(1997)}`, `/c${'x'.repeat(1988)}`]
    expect(encodeURIComponent(paths.join(',')).length).toBe(6000)
    expect((await post(app, { paths })).status).toBe(200)
    expect((await post(app, { paths: [paths[0], paths[1], `${paths[2]}x`] })).status).toBe(400)
  })

  it.each([
    null, [], 1, 'body', {}, { paths: null }, { paths: '/a' }, { paths: [] },
    { paths: Array.from({ length: 101 }, (_, i) => `/a/${i}`) },
    { paths: Array(101).fill('/duplicate') },
    ...['', 'a', 'https://example.com/a', '//example.com/a', '/a?x=1', '/a#fragment',
      '/a\\b', '/a,b', '/a\nb', '/a\u0000b', '/a\u007fb', '/a\u0085b', '/\ud800',
      `/${'x'.repeat(2048)}`, `/${'中'.repeat(667)}`, 3, null].map((path) => ({ paths: [path] })),
    ...[null, 0, '', 'not-a-date', '2026-12-11', '2026-12-11T12:00:00',
      '2026-02-29T12:00:00Z', '2026-04-31T12:00:00Z', '2026-13-01T12:00:00Z',
      '2026-12-11T24:00:00Z', '2026-12-11T12:60:00Z', '2026-12-11T12:00:00+24:00']
      .map((end) => ({ paths: ['/a'], end })),
  ].map((body) => ({ body })))('rejects invalid body, paths or end before upstream calls: %j', async ({ body }) => {
    const me = vi.fn(fetchMe)
    const fetchHits = vi.fn<AppDeps['fetchHits']>()
    const app = createApp({ fetchMe: me, fetchHits })
    const res = await post(app, body)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_request' })
    expect(me).not.toHaveBeenCalled()
    expect(fetchHits).not.toHaveBeenCalled()
  })

  it.each(['', '{', '{"paths":["/a"]'])('rejects invalid JSON: %j', async (body) => {
    const me = vi.fn(fetchMe)
    const app = createApp({ fetchMe: me })
    const res = await app.request('/dongdong/page-views', { method: 'POST', body }, env)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_request' })
    expect(me).not.toHaveBeenCalled()
  })

  it.each([
    { hits: [], more: true },
    { hits: [], more: 'false' },
    { more: false },
    batch([hit('/a'), hit('/a')]),
    batch([hit('/a'), hit('/unexpected')]),
    batch([{ ...hit('/a'), count: -1 }]),
    batch([{ ...hit('/a'), count: 1.5 }]),
    { hits: [{ ...hit('/a'), title: null }], more: false },
    { hits: [{ ...hit('/a'), event: undefined }], more: false },
  ])('rejects malformed, truncated, duplicate or unexpected hits without partial output: %j', async (raw) => {
    const diagnostic = vi.spyOn(console, 'error').mockImplementation(() => {})
    const app = createApp({ fetchMe, fetchHits: async () => raw as GoatCounterHitsRaw })
    const res = await post(app, { paths: ['/a'] })
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'upstream_error' })
    expect(JSON.stringify(diagnostic.mock.calls)).not.toContain('/unexpected')
  })

  it.each(['me', 'hits'])('sanitizes failed upstream %s calls without leaking bodies or tokens', async (stage) => {
    const diagnostic = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failure = new Error('goatcounter 429: private body test-token /private-path')
    const fetchHits = vi.fn<AppDeps['fetchHits']>(async () => { throw failure })
    const app = createApp({
      fetchMe: stage === 'me' ? async () => { throw failure } : fetchMe,
      fetchHits,
    })
    const res = await post(app, { paths: ['/a'] })
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'upstream_error' })
    expect(diagnostic).toHaveBeenCalledWith('page-views failed', {
      upstreamStatus: '429', reason: 'upstream_or_runtime_error',
    })
    expect(JSON.stringify(diagnostic.mock.calls)).not.toMatch(/private|test-token/)
    if (stage === 'me') expect(fetchHits).not.toHaveBeenCalled()
  })

  it('never reads or writes Cache API for different POST bodies', async () => {
    const cache = {
      match: vi.fn(async () => Response.json({ pages: [{ path: '/cached', count: 999 }] })),
      put: vi.fn(async () => {}),
    }
    const app = createApp({
      fetchMe, cache,
      fetchHits: async (_site, _start, _end, _limit, paths) => batch(paths!.map((path) => hit(path))),
    })
    for (const path of ['/a', '/b']) {
      const res = await post(app, { paths: [path] })
      expect(res.status).toBe(200)
      expect((await res.json() as PageViewsResponse).pages)
        .toEqual([{ path, title: `Title ${path}`, count: 1 }])
    }
    expect(cache.match).not.toHaveBeenCalled()
    expect(cache.put).not.toHaveBeenCalled()
  })

  it('resolves known sites before parsing the body and removes the former GET route', async () => {
    const me = vi.fn(fetchMe)
    const fetchHits = vi.fn<AppDeps['fetchHits']>()
    const app = createApp({ fetchMe: me, fetchHits })
    const res = await app.request('/nope/page-views', { method: 'POST', body: '{' }, env)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'unknown_site' })
    expect((await app.request('/dongdong/all-pages', {}, env)).status).toBe(404)
    expect((await app.request('/dongdong/page-views', {}, env)).status).toBe(404)
    expect(me).not.toHaveBeenCalled()
    expect(fetchHits).not.toHaveBeenCalled()
  })

  it('permits POST preflight only for configured origins', async () => {
    const app = createApp()
    const allowed = await app.request('/dongdong/page-views', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://blog.yasking.org',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    }, env)
    expect(allowed.headers.get('Access-Control-Allow-Origin')).toBe('https://blog.yasking.org')
    expect(allowed.headers.get('Access-Control-Allow-Methods')?.split(',')).toContain('POST')
    expect(allowed.headers.get('Access-Control-Allow-Headers')).toBe('content-type')
    const denied = await app.request('/dongdong/page-views', {
      method: 'OPTIONS', headers: { Origin: 'https://untrusted.example' },
    }, env)
    expect(denied.headers.get('Access-Control-Allow-Origin')).toBeNull()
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
