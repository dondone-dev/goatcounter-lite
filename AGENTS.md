# Agent Guidelines

## Commits

Follow [Conventional Commits](https://www.conventionalcommits.org/). Subject line in English, imperative mood, ≤72 chars, no trailing period.

```
feat(api): add timeseries endpoint
fix(cache): respect ttl on cold miss
chore(deps): upgrade hono to 4.x
```

Types: `feat` `fix` `refactor` `chore` `docs` `test` `perf` `style` `ci`

Stage only the files relevant to the change — never `git add .`.

If the commit was implemented by an AI agent, append a `Co-Authored-By` trailer so GitHub surfaces the agent in the Contributors list.

| Agent | Trailer (copy exactly) |
|---|---|
| Claude Code (Anthropic) | `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>` |
| OpenAI Codex | `Co-Authored-By: OpenAI Codex <noreply@openai.com>` |

For other agents, run `git log --format="%B" -1` after the tool's first commit to get the exact trailer it injected, then add a row here.

## Architecture

```
src/
  index.ts        # Hono app — route wiring, CORS, dependency injection (AppDeps)
  sites.ts         # GC_SITES secret parsing — site key -> {code, token} lookup
  goatcounter.ts    # GoatCounter API v0 client (fetchTotal, fetchHits, fetchMe, fetchBreakdown)
  range.ts          # Pure: today/month/rolling-days -> {start, end} boundaries
  timeseries.ts     # Pure transform: /stats/total -> a date/count series
  pages.ts          # Pure transform: /stats/hits -> ranked top-pages list
  breakdown.ts      # Pure transform: toprefs/browsers/systems/locations/sizes -> label/count
  cache.ts          # Cache API wrapper; no-ops outside the Workers runtime
  types.ts          # WorkerEnv, request/response shapes
```

New endpoint checklist:
1. Add the GoatCounter client call to `goatcounter.ts` (or reuse an existing one)
2. Add the response shape to `types.ts`
3. Wire the route in `index.ts`, reading dependencies through the `AppDeps` /
   `overrides` pattern so the route stays testable without a live fetch or cache
4. Add a route test in `index.test.ts`; add a dedicated test for any new pure
   transform (see `timeseries.test.ts`, `pages.test.ts`), ideally with a
   fixture trimmed from a real response rather than a hand-invented shape

## Security boundaries

- GoatCounter API tokens live only in the `GC_SITES` secret
  (`wrangler secret put GC_SITES`) — never in `wrangler.toml` vars, never
  logged, never echoed back in a response.
- `findSite` only resolves keys present in `GC_SITES`. The Worker must never
  proxy an arbitrary GoatCounter code/token supplied by the caller — that
  would turn this into an open relay for someone else's GoatCounter account.
- CORS is restricted to `ALLOWED_ORIGINS`. Widening it means updating that
  var for a specific new origin, not relaxing the middleware.
- `wrangler deploy` and `wrangler secret put` change external/production
  state. Run them only when the user explicitly asks, then verify the result
  (e.g. `wrangler tail`, a live `curl`) instead of assuming success.

## GoatCounter API field verification

The response types in `goatcounter.ts` were checked against real
`/api/v0/stats/total`, `/api/v0/stats/hits`, and `/api/v0/me` responses from
a live site on 2026-08-04 (see the fixtures in `pages.test.ts` and
`timeseries.test.ts`). GoatCounter does not version this payload per-field,
so if a route starts erroring or a new field is needed, re-verify against a
live response and the current docs before trusting the type — don't assume
the existing types stay accurate forever.

## Tests

Tests live alongside source (`src/*.test.ts`). Run before committing:

```sh
pnpm test
pnpm build
```
