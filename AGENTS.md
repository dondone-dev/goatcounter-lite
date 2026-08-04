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

For other agents, run `git log --format="%B" -1` after the tool's first commit to get the exact trailer it injected, then add a row here.

## Architecture

```
src/
  index.ts        # Hono app — route wiring, CORS, dependency injection (AppDeps)
  sites.ts         # GC_SITES secret parsing — site key -> {code, token} lookup
  goatcounter.ts    # GoatCounter API v0 client (fetchTotal, fetchHits)
  timeseries.ts     # Pure aggregation: per-page daily hits -> a single series
  cache.ts          # Cache API wrapper; no-ops outside the Workers runtime
  types.ts          # WorkerEnv, request/response shapes
```

New endpoint checklist:
1. Add the GoatCounter client call to `goatcounter.ts` (or reuse an existing one)
2. Add the response shape to `types.ts`
3. Wire the route in `index.ts`, reading dependencies through the `AppDeps` /
   `overrides` pattern so the route stays testable without a live fetch or cache
4. Add a route test in `index.test.ts`; add a dedicated test for any new pure
   transform (see `timeseries.test.ts`)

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

The response types in `goatcounter.ts` are a best-effort mapping of
GoatCounter's public API docs at the time of writing. Before relying on a
new field, verify it against a live response and the current docs — the
payload isn't contractually stable across GoatCounter versions.

## Tests

Tests live alongside source (`src/*.test.ts`). Run before committing:

```sh
pnpm test
pnpm build
```
