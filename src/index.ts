import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { toBreakdown } from './breakdown'
import type { CacheLike } from './cache'
import { resolveCache, withCache } from './cache'
import {
  BREAKDOWN_KINDS,
  fetchBreakdown,
  fetchHits,
  fetchMe,
  fetchTotal,
  type BreakdownKind,
} from './goatcounter'
import { toTopPages } from './pages'
import { rangeForDays, rangeForMonth, rangeForToday } from './range'
import { findSite } from './sites'
import { toSeries } from './timeseries'
import type {
  PageViewsResponse,
  BreakdownResponse,
  DateRange,
  SiteConfig,
  SummaryResponse,
  TimeseriesResponse,
  TopPagesResponse,
  WorkerEnv,
} from './types'

type HonoEnv = { Bindings: WorkerEnv }

export interface AppDeps {
  fetchTotal: typeof fetchTotal
  fetchHits: typeof fetchHits
  fetchMe: typeof fetchMe
  fetchBreakdown: typeof fetchBreakdown
  cache: CacheLike
}

function isBreakdownKind(value: string): value is BreakdownKind {
  return (BREAKDOWN_KINDS as readonly string[]).includes(value)
}

// `range` selects a calendar-anchored period for stat tiles; anything else
// (or no `range`) falls back to a rolling `days`-based window, which is what
// the timeseries/top-pages routes always use.
async function resolveSummaryRange(
  site: SiteConfig,
  rangeParam: string | undefined,
  daysParam: string | undefined,
  fetchMeFn: typeof fetchMe
): Promise<DateRange> {
  const now = new Date()
  if (rangeParam === 'today') return rangeForToday(now)
  if (rangeParam === 'month') return rangeForMonth(now)
  if (rangeParam === 'all') {
    const me = await fetchMeFn(site)
    return { start: me.user.created_at, end: now.toISOString() }
  }
  return rangeForDays(now, Number(daysParam ?? '30'))
}

function isTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value)
  if (!match || !Number.isFinite(Date.parse(value))) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return Number(match[3]) <= days[month - 1]!
}

function parsePageViewsRequest(value: unknown): { paths: string[]; end?: string } | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const { paths, end } = value as { paths?: unknown; end?: unknown }
  if (!Array.isArray(paths) || paths.length < 1 || paths.length > 100) return
  if (end !== undefined && !isTimestamp(end)) return
  const unique = new Set<string>()
  let encodedLength = 0
  for (const path of paths) {
    if (typeof path !== 'string' || path.length > 2048 || !path.startsWith('/') ||
        path.startsWith('//') || /[\u0000-\u001f\u007f-\u009f?#\\,]/.test(path)) return
    if (unique.has(path)) continue
    try {
      encodedLength += encodeURIComponent(path).length + (unique.size ? 3 : 0)
    } catch {
      // A lone UTF-16 surrogate cannot be encoded in an upstream URL.
      return
    }
    if (encodedLength > 6000) return
    unique.add(path)
  }
  return { paths: [...unique], ...(end === undefined ? {} : { end: end as string }) }
}

export function createApp(overrides: Partial<AppDeps> = {}) {
  const app = new Hono<HonoEnv>()

  app.use('*', async (c, next) => {
    const allowed = c.env.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim())
    return cors({ origin: allowed, allowMethods: ['GET', 'POST', 'OPTIONS'] })(c, next)
  })

  app.get('/health', (c) => c.json({ ok: true, service: 'goatcounter-lite' }))

  app.get('/:site/summary', async (c) => {
    const site = findSite(c.env, c.req.param('site'))
    if (!site) return c.json({ error: 'unknown_site' }, 404)

    const deps: AppDeps = { fetchTotal, fetchHits, fetchMe, fetchBreakdown, cache: resolveCache(), ...overrides }
    const range = await resolveSummaryRange(
      site,
      c.req.query('range'),
      c.req.query('days'),
      deps.fetchMe
    )
    const ttl = Number(c.env.CACHE_TTL_SECONDS)

    return withCache(deps.cache, c.req.raw, ttl, async () => {
      const raw = await deps.fetchTotal(site, range.start, range.end)
      const body: SummaryResponse = {
        site: site.key,
        range,
        total: raw.total,
        totalEvents: raw.total_events,
      }
      return c.json(body)
    })
  })

  app.get('/:site/timeseries', async (c) => {
    const site = findSite(c.env, c.req.param('site'))
    if (!site) return c.json({ error: 'unknown_site' }, 404)

    const deps: AppDeps = { fetchTotal, fetchHits, fetchMe, fetchBreakdown, cache: resolveCache(), ...overrides }
    const days = Number(c.req.query('days') ?? '30')
    const range = rangeForDays(new Date(), days)
    const ttl = Number(c.env.CACHE_TTL_SECONDS)

    return withCache(deps.cache, c.req.raw, ttl, async () => {
      const raw = await deps.fetchTotal(site, range.start, range.end)
      const body: TimeseriesResponse = {
        site: site.key,
        range,
        series: toSeries(raw),
      }
      return c.json(body)
    })
  })

  app.get('/:site/top-pages', async (c) => {
    const site = findSite(c.env, c.req.param('site'))
    if (!site) return c.json({ error: 'unknown_site' }, 404)

    const deps: AppDeps = { fetchTotal, fetchHits, fetchMe, fetchBreakdown, cache: resolveCache(), ...overrides }
    const days = Number(c.req.query('days') ?? '30')
    const limit = Number(c.req.query('limit') ?? '10')
    const range = rangeForDays(new Date(), days)
    const ttl = Number(c.env.CACHE_TTL_SECONDS)

    return withCache(deps.cache, c.req.raw, ttl, async () => {
      const raw = await deps.fetchHits(site, range.start, range.end, limit)
      const body: TopPagesResponse = {
        site: site.key,
        range,
        pages: toTopPages(raw, limit),
      }
      return c.json(body)
    })
  })

  app.post('/:site/page-views', async (c) => {
    const site = findSite(c.env, c.req.param('site'))
    if (!site) return c.json({ error: 'unknown_site' }, 404)

    let request
    try {
      request = parsePageViewsRequest(await c.req.json())
    } catch {
      return c.json({ error: 'invalid_request' }, 400)
    }
    if (!request) return c.json({ error: 'invalid_request' }, 400)

    // POST responses bypass Cache API. Pin the snapshot before any upstream call.
    const end = request.end ?? new Date().toISOString()
    const deps = { fetchHits, fetchMe, ...overrides }
    try {
      const me = await deps.fetchMe(site)
      const range = { start: me.user.created_at, end }
      const raw = await deps.fetchHits(site, range.start, range.end, 100, request.paths)
      if (!Array.isArray(raw.hits) || raw.more !== false) {
        throw new Error('invalid_hits_response')
      }
      const remaining = new Set(request.paths)
      const body: PageViewsResponse = { site: site.key, range, pages: [] }
      for (const hit of raw.hits) {
        if (!hit || !remaining.delete(hit.path) || typeof hit.title !== 'string' ||
            typeof hit.event !== 'boolean' || !Number.isSafeInteger(hit.count) || hit.count < 0) {
          throw new Error('invalid_hits_response')
        }
        if (!hit.event) body.pages.push({ path: hit.path, title: hit.title, count: hit.count })
      }
      return c.json(body)
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      console.error('page-views failed', {
        upstreamStatus: /^goatcounter (\d+):/.exec(message)?.[1],
        reason: message === 'invalid_hits_response' ? message : 'upstream_or_runtime_error',
      })
      // Never expose upstream error bodies/tokens or return partial counts.
      return c.json({ error: 'upstream_error' }, 502)
    }
  })

  app.get('/:site/breakdown/:kind', async (c) => {
    const site = findSite(c.env, c.req.param('site'))
    if (!site) return c.json({ error: 'unknown_site' }, 404)

    const kindParam = c.req.param('kind')
    if (!isBreakdownKind(kindParam)) {
      return c.json({ error: 'unknown_breakdown_kind', allowed: BREAKDOWN_KINDS }, 400)
    }

    const deps: AppDeps = { fetchTotal, fetchHits, fetchMe, fetchBreakdown, cache: resolveCache(), ...overrides }
    const days = Number(c.req.query('days') ?? '30')
    const limit = Number(c.req.query('limit') ?? '10')
    const range = rangeForDays(new Date(), days)
    const ttl = Number(c.env.CACHE_TTL_SECONDS)

    return withCache(deps.cache, c.req.raw, ttl, async () => {
      const raw = await deps.fetchBreakdown(site, kindParam, range.start, range.end, limit)
      const body: BreakdownResponse = {
        site: site.key,
        range,
        kind: kindParam,
        items: toBreakdown(raw, limit),
      }
      return c.json(body)
    })
  })

  return app
}

export default createApp()
