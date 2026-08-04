# goatcounter-lite

[中文文档](./README.zh.md)

A minimal Cloudflare Workers proxy that turns [GoatCounter](https://www.goatcounter.com/)'s stats API into a small, cached, frontend-friendly JSON API — so you can build your own stats page instead of embedding GoatCounter's own dashboard or its default charts.

## Why

GoatCounter's stats API requires a per-site Bearer token. That token can't be shipped to a static site's client-side JavaScript. This Worker holds the token as a secret, exposes a handful of read-only, cached endpoints, and lets any static frontend fetch clean JSON without ever seeing the token.

## API

| Endpoint | Description |
|---|---|
| `GET /health` | Service health check. |
| `GET /:site/summary?days=30` | Total pageviews/events for the period. |
| `GET /:site/timeseries?days=30` | Daily pageview counts — for sparklines or a line chart. |
| `GET /:site/top-pages?days=30&limit=10` | Top N pages by pageviews. |

`:site` is a key you define in the `GC_SITES` secret (below); it never exposes the underlying GoatCounter code or token to the caller.

## Configuration

Runtime vars (`wrangler.toml`):

```toml
[vars]
CACHE_TTL_SECONDS = "300"
ALLOWED_ORIGINS = "https://your-blog.example.com"
```

Secret (never checked in):

```sh
wrangler secret put GC_SITES
# JSON array, e.g.:
# [{"key":"myblog","code":"mygoatcountercode","token":"gc-api-token"}]
```

Copy `.dev.vars.example` to `.dev.vars` for local development with `wrangler dev`.

## Development

```sh
pnpm install
pnpm test
pnpm build
pnpm dev
```

## Status

Deployed and verified against a live GoatCounter site (blog.yasking.org) on 2026-08-04: all four endpoints were exercised end-to-end with `wrangler dev` and against the production deployment, and the response shapes in `src/goatcounter.ts` were checked against real `/api/v0/stats/total`, `/api/v0/stats/hits`, and `/api/v0/me` payloads. `src/pages.test.ts` and `src/timeseries.test.ts` pin down the live response shapes (including quirks like untitled pages returning `title: ""` and `weekly`/`monthly` rollups appearing on arbitrary days) as regression tests. If GoatCounter changes its API, re-verify per `AGENTS.md`.

## License

MIT
