// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { gapThresholdMs, withGapBreaks } from '@/utils/chartGaps'

const MINUTE = 60_000
const every = (stepMs, count, from = 0) =>
  Array.from({ length: count }, (_, i) => [from + i * stepMs, i])

describe('gapThresholdMs', () => {
  it('is four sampling steps, the step being the median spacing', () => {
    const points = [...every(MINUTE, 10), ...every(MINUTE, 10, 60 * MINUTE)]
    expect(gapThresholdMs(points)).toBe(4 * MINUTE)
  })

  it('takes the bucket size when buckets are wider than the samples', () => {
    expect(gapThresholdMs(every(MINUTE, 10), 10 * MINUTE)).toBe(40 * MINUTE)
  })

  it('cannot tell a gap from fewer than three points', () => {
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

  it('tolerates a late sample within four steps', () => {
    const points = [...every(MINUTE, 5), [7 * MINUTE, 1], [8 * MINUTE, 2]]
    expect(withGapBreaks(points)).toEqual(points)
  })
})
