// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { gapThresholdMs, withGapBreaks } from '@/utils/chartGaps'

const MINUTE = 60_000
const every = (stepMs, count, from = 0) =>
  Array.from({ length: count }, (_, i) => [from + i * stepMs, i])

const HOUR = 60 * MINUTE

describe('gapThresholdMs', () => {
  it('is four polling intervals on a raw read', () => {
    const sampling = { tierServed: 'raw', pollingInterval: 60, storeChangesOnly: false }
    expect(gapThresholdMs(every(10 * MINUTE, 10), sampling)).toBe(4 * MINUTE)
  })

  it('is four buckets when buckets are wider than the polling interval', () => {
    const sampling = { tierServed: 'raw', pollingInterval: 60, bucketSize: 10 * MINUTE }
    expect(gapThresholdMs(every(10 * MINUTE, 10), sampling)).toBe(40 * MINUTE)
  })

  it('is four hours on the hourly tier and four days on the daily one', () => {
    expect(gapThresholdMs(every(HOUR, 10), { tierServed: 'hourly', pollingInterval: 60 })).toBe(
      4 * HOUR,
    )
    expect(gapThresholdMs(every(HOUR, 10), { tierServed: 'daily', pollingInterval: 60 })).toBe(
      96 * HOUR,
    )
  })

  it('never breaks a DCI without a polling interval or one that stores changes only', () => {
    const points = [...every(MINUTE, 10), ...every(MINUTE, 10, 60 * MINUTE)]
    expect(gapThresholdMs(points, { tierServed: 'raw', pollingInterval: 0 })).toBe(0)
    expect(
      gapThresholdMs(points, { tierServed: 'raw', pollingInterval: 60, storeChangesOnly: true }),
    ).toBe(0)
  })

  it('takes the tier step on an older server too', () => {
    expect(gapThresholdMs(every(HOUR, 10), { tierServed: 'hourly' })).toBe(4 * HOUR)
  })

  it('without a polling interval (older server), is four median spacings', () => {
    const points = [...every(MINUTE, 10), ...every(MINUTE, 10, 60 * MINUTE)]
    expect(gapThresholdMs(points)).toBe(4 * MINUTE)
  })

  it('without a polling interval, takes the bucket size when buckets are wider', () => {
    expect(gapThresholdMs(every(MINUTE, 10), { bucketSize: 10 * MINUTE })).toBe(40 * MINUTE)
  })

  it('without a polling interval, cannot tell a gap from fewer than three points', () => {
    expect(gapThresholdMs(every(MINUTE, 2))).toBe(0)
  })
})

describe('withGapBreaks', () => {
  it('puts a null point inside each gap, so the line breaks there', () => {
    const points = [...every(MINUTE, 5), ...every(MINUTE, 5, 30 * MINUTE)]
    const broken = withGapBreaks(points)

    expect(broken).toHaveLength(11)
    expect(broken[5]).toEqual([(4 * MINUTE + 30 * MINUTE) / 2, null])
  })

  it('leaves evenly spaced samples alone', () => {
    const points = every(MINUTE, 20)
    expect(withGapBreaks(points)).toEqual(points)
  })

  it('breaks where a polling DCI missed more than four polls', () => {
    const points = [...every(MINUTE, 3), [10 * MINUTE, 1]]
    expect(withGapBreaks(points, { tierServed: 'raw', pollingInterval: 60 })).toHaveLength(5)
  })

  it('tolerates a late sample within four steps', () => {
    const points = [...every(MINUTE, 5), [7 * MINUTE, 1], [8 * MINUTE, 2]]
    expect(withGapBreaks(points)).toEqual(points)
  })
})
