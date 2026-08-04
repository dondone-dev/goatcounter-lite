import { describe, expect, it } from 'vitest'
import { aggregateByDay } from './timeseries'

describe('aggregateByDay', () => {
  it('sums daily counts across pages and sorts by date', () => {
    const result = aggregateByDay({
      hits: [
        {
          path: '/b',
          title: null,
          count: 1,
          stats: [{ day: '2026-08-02', daily: 4 }],
        },
        {
          path: '/a',
          title: null,
          count: 2,
          stats: [
            { day: '2026-08-01', daily: 2 },
            { day: '2026-08-02', daily: 1 },
          ],
        },
      ],
    })

    expect(result).toEqual([
      { date: '2026-08-01', count: 2 },
      { date: '2026-08-02', count: 5 },
    ])
  })

  it('returns an empty series when no page has daily stats', () => {
    const result = aggregateByDay({ hits: [{ path: '/a', title: null, count: 1 }] })
    expect(result).toEqual([])
  })
})
