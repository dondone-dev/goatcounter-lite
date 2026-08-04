import { describe, expect, it } from 'vitest'
import type { GoatCounterHitsRaw } from './goatcounter'
import { toTopPages } from './pages'

// Trimmed from a live GoatCounter response for blog.yasking.org
// (GET /api/v0/stats/hits, path /a/1785396612), captured 2026-08-04.
// Untitled pages come back with title: "" — not null — and some days
// carry extra weekly/monthly rollups alongside daily.
const LIVE_FIXTURE: GoatCounterHitsRaw = {
  hits: [
    {
      count: 97,
      path_id: 81121918,
      path: '/a/register-us-kg-free-domain.html',
      event: false,
      title: '注册 US.KG 免费域名（dpdns.org）',
      max: 3,
      stats: [
        { day: '2026-07-05', hourly: new Array(24).fill(0), daily: 5, weekly: 33, monthly: 97 },
        { day: '2026-07-06', hourly: new Array(24).fill(0), daily: 5 },
      ],
    },
    {
      count: 32,
      path_id: 97396473,
      path: '/a/1785396612',
      event: false,
      title: '',
      max: 2,
      stats: [{ day: '2026-06-01', hourly: new Array(24).fill(0), daily: 0 }],
    },
    {
      count: 9,
      path_id: 12345678,
      path: '/a/some-other-post.html',
      event: false,
      title: 'Some Other Post',
      max: 1,
      stats: [],
    },
  ],
  total: 4439,
  more: true,
}

describe('toTopPages', () => {
  it('maps path/title/count and preserves an empty (untitled) title as ""', () => {
    const result = toTopPages(LIVE_FIXTURE, 10)
    expect(result).toEqual([
      { path: '/a/register-us-kg-free-domain.html', title: '注册 US.KG 免费域名（dpdns.org）', count: 97 },
      { path: '/a/1785396612', title: '', count: 32 },
      { path: '/a/some-other-post.html', title: 'Some Other Post', count: 9 },
    ])
  })

  it('caps results to the requested limit without re-sorting', () => {
    const result = toTopPages(LIVE_FIXTURE, 2)
    expect(result).toEqual([
      { path: '/a/register-us-kg-free-domain.html', title: '注册 US.KG 免费域名（dpdns.org）', count: 97 },
      { path: '/a/1785396612', title: '', count: 32 },
    ])
  })

  it('returns an empty list when there are no hits', () => {
    expect(toTopPages({ hits: [], total: 0, more: false }, 10)).toEqual([])
  })
})
