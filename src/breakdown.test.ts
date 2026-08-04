import { describe, expect, it } from 'vitest'
import { toBreakdown } from './breakdown'

describe('toBreakdown', () => {
  it('prefers name, falls back to id, then to an empty label', () => {
    const result = toBreakdown(
      {
        stats: [
          { id: 'Google', name: 'Google', count: 989, ref_scheme: 'g' },
          { name: '', count: 686, ref_scheme: 'o' },
          { id: 'phone', name: '', count: 455 },
        ],
        more: true,
      },
      10
    )

    expect(result).toEqual([
      { label: 'Google', count: 989 },
      { label: '', count: 686 },
      { label: 'phone', count: 455 },
    ])
  })

  it('caps results to the requested limit', () => {
    const result = toBreakdown(
      {
        stats: [
          { name: 'Chrome', count: 10 },
          { name: 'Safari', count: 5 },
          { name: 'Firefox', count: 1 },
        ],
        more: false,
      },
      2
    )
    expect(result).toEqual([
      { label: 'Chrome', count: 10 },
      { label: 'Safari', count: 5 },
    ])
  })

  it('returns an empty list when there is no data', () => {
    expect(toBreakdown({ stats: [], more: false }, 10)).toEqual([])
  })
})
