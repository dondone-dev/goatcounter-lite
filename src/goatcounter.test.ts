import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchHits, type GoatCounterHitsRaw } from './goatcounter'

const site = { key: 'test-site', code: 'test-code', token: 'test-token' }
const start = '2005-02-11T00:58:56.646233Z'
const end = '2026-12-11T12:00:00.000Z'
const raw: GoatCounterHitsRaw = { hits: [], total: 0, more: false }

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchHits', () => {
  it('encodes exact alias and language names as one by-name selection', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json(raw))
    vi.stubGlobal('fetch', request)

    const paths = ['/a/文章.html/', '/en/a/quote" & plus+.html', '/a/%2C']
    expect(await fetchHits(site, start, end, 100, paths)).toEqual(raw)
    const [input, init] = request.mock.calls[0]!
    const url = new URL(String(input))
    expect(url.origin + url.pathname).toBe('https://test-code.goatcounter.com/api/v0/stats/hits')
    expect([...url.searchParams]).toEqual([
      ['start', start],
      ['end', end],
      ['limit', '100'],
      ['path_by_name', 'true'],
      ['include_paths', paths.join(',')],
    ])
    expect(url.search).toContain(`include_paths=${encodeURIComponent(paths.join(','))}`)
    expect(init?.headers).toEqual({ Authorization: 'Bearer test-token' })
  })

  it.each([undefined, []])('omits selection parameters for rankings (%s)', async (include) => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json(raw))
    vi.stubGlobal('fetch', request)

    await fetchHits(site, start, end, 10, include)
    const url = new URL(String(request.mock.calls[0]![0]))
    expect([...url.searchParams]).toEqual([
      ['start', start],
      ['end', end],
      ['limit', '10'],
    ])
  })

  it('rejects upstream HTTP errors instead of treating them as an empty last page', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(
      new Response('rate limited', { status: 429 })
    ))
    await expect(fetchHits(site, start, end, 50, ['/a'])).rejects.toThrow('goatcounter 429: rate limited')
  })

  it('rejects malformed upstream JSON', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response('{')))
    await expect(fetchHits(site, start, end, 50)).rejects.toThrow()
  })
})
