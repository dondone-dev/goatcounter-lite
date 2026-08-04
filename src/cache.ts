export interface CacheLike {
  match(request: Request): Promise<Response | undefined>
  put(request: Request, response: Response): Promise<void>
}

const noopCache: CacheLike = {
  async match() {
    return undefined
  },
  async put() {},
}

// Falls back to a no-op outside the Workers runtime (e.g. under vitest),
// where the `caches` global does not exist.
export function resolveCache(): CacheLike {
  const globalCaches = (globalThis as { caches?: CacheStorage }).caches
  return (globalCaches?.default as CacheLike | undefined) ?? noopCache
}

export async function withCache(
  cache: CacheLike,
  request: Request,
  ttlSeconds: number,
  build: () => Promise<Response>
): Promise<Response> {
  const cached = await cache.match(request)
  if (cached) return cached

  const response = await build()
  const cachedResponse = new Response(response.body, response)
  cachedResponse.headers.set('Cache-Control', `public, max-age=${ttlSeconds}`)
  await cache.put(request, cachedResponse.clone())
  return cachedResponse
}
