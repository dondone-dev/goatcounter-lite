import { describe, expect, it } from 'vitest'
import { rangeForDays, rangeForMonth, rangeForToday } from './range'

describe('rangeForToday', () => {
  it('starts at 00:00:00 UTC on the current date and ends at now', () => {
    const now = new Date('2026-08-04T15:30:00.000Z')
    expect(rangeForToday(now)).toEqual({
      start: '2026-08-04T00:00:00.000Z',
      end: now.toISOString(),
    })
  })
})

describe('rangeForMonth', () => {
  it('starts on the 1st of the current UTC month and ends at now', () => {
    const now = new Date('2026-08-04T15:30:00.000Z')
    expect(rangeForMonth(now)).toEqual({
      start: '2026-08-01T00:00:00.000Z',
      end: now.toISOString(),
    })
  })

  it('handles the first day of the month correctly', () => {
    const now = new Date('2026-01-01T00:05:00.000Z')
    expect(rangeForMonth(now)).toEqual({
      start: '2026-01-01T00:00:00.000Z',
      end: now.toISOString(),
    })
  })
})

describe('rangeForDays', () => {
  it('starts N*24h before now', () => {
    const now = new Date('2026-08-04T12:00:00.000Z')
    expect(rangeForDays(now, 7)).toEqual({
      start: '2026-07-28T12:00:00.000Z',
      end: now.toISOString(),
    })
  })
})
