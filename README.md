# goatcounter-lite

[中文文档](./README.zh.md)

A minimal Cloudflare Workers proxy that turns [GoatCounter](https://www.goatcounter.com/)'s stats API into a small, cached, frontend-friendly JSON API — so you can build your own stats page instead of embedding GoatCounter's own dashboard or its default charts.

## Why

GoatCounter's stats API requires a per-site Bearer token. That token can't be shipped to a static site's client-side JavaScript. This Worker holds the token as a secret, exposes a handful of read-only, cached endpoints, and lets any static frontend fetch clean JSON without ever seeing the token.

## API

| Endpoint | Description |
|---|---|
| `GET /health` | Service health check. |
| `GET /:site/summary?days=30` | Total pageviews/events over a rolling N-day window. |
| `GET /:site/summary?range=today\|month\|all` | Total pageviews/events for a calendar-anchored period: today so far, this calendar month so far, or all time (since GoatCounter started recording this site — anchored to the token's `/api/v0/me` `created_at`, not a guessed start date). |
| `GET /:site/timeseries?days=30` | Daily pageview counts — for sparklines or a line chart. |
| `GET /:site/top-pages?days=30&limit=10` | Top N pages by pageviews. |
| `GET /:site/breakdown/:kind?days=30&limit=10` | Top N entries for one of `toprefs` (referrers), `browsers`, `systems` (OS), `locations`, `sizes` (device category). `:kind` is validated against that allow-list; anything else is a 400. |

`:site` is a key you define in the `GC_SITES` secret (below); it never exposes the underlying GoatCounter code or token to the caller.

`breakdown` items are `{ label, count }`, where `label` is GoatCounter's `name` falling back to `id`, and can be an **empty string** — e.g. "direct/other" referrers, or an unrecognized browser. `sizes` always has an empty `name`; its `id` (`phone`/`tablet`/`desktop`/`desktophd`/`unknown`) is the real label. Decide how to display an empty label in your own frontend — this Worker doesn't invent copy for it.

**No unique-visitor count.** GoatCounter's basic stats API (the scope this token uses) only exposes pageview totals — there is no separate "unique visitors" number available through `/api/v0/stats/total` or `/api/v0/stats/hits`. Every `total`/`daily`/`count` field here is a pageview count, not a visitor count.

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

Deployed and verified against a live GoatCounter site (blog.yasking.org) on 2026-08-04, including the `toprefs`/`browsers`/`systems`/`locations`/`sizes` breakdown endpoints: every endpoint was exercised end-to-end with `wrangler dev` and against the production deployment, and the response shapes in `src/goatcounter.ts` were checked against real payloads. `src/pages.test.ts`, `src/timeseries.test.ts`, and `src/breakdown.test.ts` pin down the live response shapes (including quirks like untitled pages returning `title: ""`, `weekly`/`monthly` rollups appearing on arbitrary days, and blank `name`/`id` on "direct/other" referrers) as regression tests. If GoatCounter changes its API, re-verify per `AGENTS.md`.

## License

MIT
