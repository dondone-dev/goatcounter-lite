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
})
