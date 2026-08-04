import { describe, expect, it } from 'vitest'
import { toSeries } from './timeseries'

describe('toSeries', () => {
  it('maps each day in stats to a date/count point, preserving GoatCounter order', () => {
    const result = toSeries({
      total: 6,
      total_events: 0,
      total_utc: 6,
      stats: [
        { day: '2026-08-01', hourly: new Array(24).fill(0), daily: 2 },
        { day: '2026-08-02', hourly: new Array(24).fill(0), daily: 4 },
      ],
    })

    expect(result).toEqual([
      { date: '2026-08-01', count: 2 },
      { date: '2026-08-02', count: 4 },
    ])
  })

  it('returns an empty series when stats is empty', () => {
    const result = toSeries({ total: 0, total_events: 0, total_utc: 0, stats: [] })
    expect(result).toEqual([])
  })

  it('ignores optional weekly/monthly rollups present on some days (live shape)', () => {
    // GoatCounter attaches weekly/monthly to whichever day a rollup boundary
    // falls on (captured from blog.yasking.org, path /, 2026-08-04).
    const result = toSeries({
      total: 340,
      total_events: 0,
      total_utc: 341,
      stats: [
        { day: '2026-07-05', hourly: new Array(24).fill(0), daily: 77, weekly: 741, monthly: 2616 },
        { day: '2026-07-06', hourly: new Array(24).fill(0), daily: 122 },
        { day: '2026-07-12', hourly: new Array(24).fill(0), daily: 110, weekly: 749 },
      ],
    })

    expect(result).toEqual([
      { date: '2026-07-05', count: 77 },
      { date: '2026-07-06', count: 122 },
      { date: '2026-07-12', count: 110 },
    ])
  })
})
