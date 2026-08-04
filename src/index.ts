import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { CacheLike } from './cache'
import { resolveCache, withCache } from './cache'
import { fetchHits, fetchTotal } from './goatcounter'
import { findSite } from './sites'
import { aggregateByDay } from './timeseries'
import type {
  SummaryResponse,
  TimeseriesResponse,
  TopPagesResponse,
  WorkerEnv,
} from './types'

type HonoEnv = { Bindings: WorkerEnv }

export interface AppDeps {
  fetchTotal: typeof fetchTotal
  fetchHits: typeof fetchHits
  cache: CacheLike
}

function dateRange(days: number): { start: string; end: string } {
  const end = new Date()
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000)
  return { start: start.toISOString(), end: end.toISOString() }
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

    const deps: AppDeps = { fetchTotal, fetchHits, cache: resolveCache(), ...overrides }
    const days = Number(c.req.query('days') ?? '30')
    const range = dateRange(days)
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

    const deps: AppDeps = { fetchTotal, fetchHits, cache: resolveCache(), ...overrides }
    const days = Number(c.req.query('days') ?? '30')
    const range = dateRange(days)
    const ttl = Number(c.env.CACHE_TTL_SECONDS)

    return withCache(deps.cache, c.req.raw, ttl, async () => {
      const raw = await deps.fetchHits(site, range.start, range.end, 100)
      const body: TimeseriesResponse = {
        site: site.key,
        range,
        series: aggregateByDay(raw),
      }
      return c.json(body)
    })
  })

  app.get('/:site/top-pages', async (c) => {
    const site = findSite(c.env, c.req.param('site'))
    if (!site) return c.json({ error: 'unknown_site' }, 404)

    const deps: AppDeps = { fetchTotal, fetchHits, cache: resolveCache(), ...overrides }
    const days = Number(c.req.query('days') ?? '30')
    const limit = Number(c.req.query('limit') ?? '10')
    const range = dateRange(days)
    const ttl = Number(c.env.CACHE_TTL_SECONDS)

    return withCache(deps.cache, c.req.raw, ttl, async () => {
      const raw = await deps.fetchHits(site, range.start, range.end, limit)
      const body: TopPagesResponse = {
        site: site.key,
        range,
        pages: raw.hits
          .slice(0, limit)
          .map((hit) => ({ path: hit.path, title: hit.title, count: hit.count })),
      }
      return c.json(body)
    })
  })

  return app
}

export default createApp()
