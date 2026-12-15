/**
 * Breaks a line where samples are missing, as the legacy LineChart does: two samples further
 * apart than four sampling steps. Legacy takes the step from the DCI's polling interval, which the
 * WebAPI history does not carry, so the step here is the median spacing of the samples.
 */
const GAP_STEPS = 4

/**
 * @param {Array<[number, number|null]>} points - [ms, value], oldest first
 * @param {number} [bucketSizeMs] - the history's `bucketSize` on a bucketed read
 * @returns {number} ms; 0 when there are too few points to tell a gap
 */
export function gapThresholdMs(points, bucketSizeMs = 0) {
  if (points.length < 3) return 0
  const spacings = []
  for (let i = 1; i < points.length; i++) spacings.push(points[i][0] - points[i - 1][0])
  spacings.sort((a, b) => a - b)
  const step = Math.max(spacings[Math.floor(spacings.length / 2)], bucketSizeMs || 0)
  return step > 0 ? GAP_STEPS * step : 0
}

/**
 * @param {Array<[number, number|null]>} points - [ms, value], oldest first
 * @param {number} [bucketSizeMs] - the history's `bucketSize` on a bucketed read
 * @returns {Array<[number, number|null]>} the points, with a null point (where ECharts breaks
 *   the line) inside each gap
 */
export function withGapBreaks(points, bucketSizeMs = 0) {
  const threshold = gapThresholdMs(points, bucketSizeMs)
  if (!threshold) return points
  const out = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const previous = points[i - 1][0]
    if (points[i][0] - previous > threshold) out.push([(previous + points[i][0]) / 2, null])
    out.push(points[i])
  }
  return out
}
