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

export function createApp(overrides: Partial<AppDeps> = {}) {
  const app = new Hono<HonoEnv>()

  app.use('*', async (c, next) => {
    const allowed = c.env.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim())
    return cors({ origin: allowed, allowMethods: ['GET', 'OPTIONS'] })(c, next)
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
