/**
 * Breaks a line where samples are missing, as the legacy LineChart does: two samples further
 * apart than four sampling steps. The step is the DCI's polling interval on raw reads, an hour or
 * a day on the aggregate tiers. A DCI without a polling interval (push, OTLP, computed) or one
 * that stores changes only is sparse by design and never breaks.
 */
const GAP_STEPS = 4

const TIER_STEP_MS = { hourly: 3600_000, daily: 86400_000 }

/**
 * What a history answer says about its sampling. `pollingInterval` and `storeChangesOnly` are
 * missing on servers before netxms e18a463d85; the step is then the median sample spacing.
 *
 * @typedef {object} SamplingInfo
 * @property {number} [bucketSize] - ms, on a bucketed raw read
 * @property {'raw'|'hourly'|'daily'} [tierServed]
 * @property {number} [pollingInterval] - seconds; 0 for push, OTLP and computed DCIs
 * @property {boolean} [storeChangesOnly]
 */

function medianSpacing(points) {
  const spacings = []
  for (let i = 1; i < points.length; i++) spacings.push(points[i][0] - points[i - 1][0])
  spacings.sort((a, b) => a - b)
  return spacings[Math.floor(spacings.length / 2)]
}

/**
 * @param {Array<[number, number|null]>} points - [ms, value], oldest first
 * @param {SamplingInfo|null} [sampling] - the history answer
 * @returns {number} ms; 0 when the series never breaks or there are too few points to tell
 */
export function gapThresholdMs(points, sampling = null) {
  if (points.length < 2) return 0
  const known = typeof sampling?.pollingInterval === 'number'
  if (known && (sampling.pollingInterval <= 0 || sampling.storeChangesOnly)) return 0

  const tierStep = TIER_STEP_MS[sampling?.tierServed]
  if (tierStep) return GAP_STEPS * tierStep

  const bucketSize = sampling?.bucketSize || 0
  if (known) return GAP_STEPS * Math.max(sampling.pollingInterval * 1000, bucketSize)

  if (points.length < 3) return 0
  const step = Math.max(medianSpacing(points), bucketSize)
  return step > 0 ? GAP_STEPS * step : 0
}

/**
 * @param {Array<[number, number|null]>} points - [ms, value], oldest first
 * @param {SamplingInfo|null} [sampling] - the history answer
 * @returns {Array<[number, number|null]>} the points, with a null point (where ECharts breaks
 *   the line) inside each gap
 */
export function withGapBreaks(points, sampling = null) {
  const threshold = gapThresholdMs(points, sampling)
  if (!threshold) return points
  const out = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const previous = points[i - 1][0]
    if (points[i][0] - previous > threshold) out.push([(previous + points[i][0]) / 2, null])
    out.push(points[i])
  }
  return out
}
