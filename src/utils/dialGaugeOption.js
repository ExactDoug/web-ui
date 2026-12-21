import { formatWithMultiplier } from '@/utils/chartTheme'

// Proportions are drawn for a 96 px track radius and scale with the radius the cell allows.
const BASE_RADIUS = 96
const START_ANGLE = 210
const END_ANGLE = -30
// A dart, tip up, scaled into the pointer's width x length box.
const ARROW = 'path://M50 0L100 88L50 100L0 88Z'
// Half the gap between two adjacent zones on the band, as a fraction of the sweep.
const ZONE_GAP = 0.005

/**
 * Axis line colour stops for the zone band: each zone in its colour, the rest of the scale left
 * out, and a small gap where two zones meet.
 *
 * @param {{ from: number, to: number, color: string }[]} bands - see gaugeDisplay.zoneBands
 * @returns {[number, string][]}
 */
export function zoneBandStops(bands) {
  const stops = []
  let reached = 0
  bands.forEach((band, i) => {
    if (band.from > reached) stops.push([band.from, 'transparent'])
    const next = bands[i + 1]
    const meets = next && Math.abs(next.from - band.to) < 1e-9
    stops.push([meets ? band.to - ZONE_GAP : band.to, band.color])
    if (meets) stops.push([band.to + ZONE_GAP, 'transparent'])
    reached = meets ? band.to + ZONE_GAP : band.to
  })
  if (reached < 1) stops.push([1, 'transparent'])
  return stops
}

function scaleLabel(value) {
  return Math.abs(value) >= 10000
    ? formatWithMultiplier(value)
    : String(Math.round(value * 100) / 100)
}

/**
 * One dial of the gauge widget: a neutral track filled up to the value, the zones as a thin band
 * outside it with the scale beyond, and a short arrow that leaves the centre to the value text.
 *
 * @param {object} p
 * @param {number} p.value
 * @param {string} p.text - the value as shown
 * @param {string} p.name
 * @param {boolean} p.showName
 * @param {boolean} p.unavailable - no fill and no arrow
 * @param {string} p.color - fill colour
 * @param {{ from: number, to: number, color: string }[]} p.bands - zones; empty for none
 * @param {{ min: number, max: number }} p.range
 * @param {{ text: string, muted: string, grid: string }} p.ink
 * @param {number} p.width - cell size in px, 0 while unmeasured
 * @param {number} p.height
 */
export function dialGaugeOption({
  value,
  text,
  name,
  showName,
  unavailable,
  color,
  bands,
  range,
  ink,
  width,
  height,
}) {
  const w = width || 350
  const h = height || 230
  const radius = Math.max(24, Math.min((h - 8) / 2.2, (w - 8) / 2.35))
  const k = radius / BASE_RADIUS
  const font = (px, min, max) => Math.round(Math.min(max, Math.max(min, px * k)))
  const scaleFont = font(10, 8, 12)
  const nameFont = font(12, 10, 15)
  const track = 10 * k
  // The value sits inside the track, so a long one gets a smaller font.
  const inside = 2 * (radius - track) * 0.9
  const valueFont = Math.max(
    9,
    Math.min(
      unavailable ? font(16, 11, 22) : font(28, 12, 44),
      Math.floor(inside / (Math.max(1, text.length) * 0.6)),
    ),
  )
  // Clear of the zone band whatever size the scale font is clamped to.
  const labelRadius = radius + 15 * k + scaleFont * 1.1

  const above = labelRadius + scaleFont / 2
  const below = 0.77 * radius + nameFont / 2
  const center = [w / 2, (h - above - below) / 2 + above]
  const filled = (value - range.min) / (range.max - range.min) > 0.003

  const common = {
    type: 'gauge',
    center,
    startAngle: START_ANGLE,
    endAngle: END_ANGLE,
    min: range.min,
    max: range.max,
    axisTick: { show: false },
    anchor: { show: false },
  }

  const band = {
    ...common,
    radius: radius + 13.5 * k,
    axisLine: { lineStyle: { width: 3 * k, color: zoneBandStops(bands) } },
    progress: { show: false },
    pointer: { show: false },
    splitLine: { show: false },
    axisLabel: { show: false },
    title: { show: false },
    detail: { show: false },
    data: [{ value }],
  }

  const dial = {
    ...common,
    radius: radius + track / 2,
    splitNumber: 4,
    axisLine: { roundCap: true, lineStyle: { width: track, color: [[1, ink.grid]] } },
    progress: {
      show: !unavailable && filled,
      roundCap: true,
      width: track,
      itemStyle: { color },
    },
    pointer: {
      show: !unavailable,
      icon: ARROW,
      width: 7 * k,
      length: 34 * k,
      offsetCenter: [0, -(radius - 42 * k)],
      keepAspect: false,
      itemStyle: { color: ink.text },
    },
    // With no split line the label radius is the series radius minus this distance.
    splitLine: { show: false, length: 0, distance: 0 },
    axisLabel: {
      distance: radius + track / 2 - labelRadius,
      color: ink.muted,
      fontSize: scaleFont,
      formatter: scaleLabel,
    },
    title: {
      show: showName,
      offsetCenter: [0, 0.77 * radius],
      fontSize: nameFont,
      color: ink.muted,
      width: Math.max(0, w - 16),
      overflow: 'truncate',
    },
    detail: {
      offsetCenter: [0, 6 * k],
      fontSize: valueFont,
      fontWeight: 'bold',
      color: unavailable ? ink.muted : ink.text,
      formatter: () => text,
    },
    data: [{ value, name }],
  }

  return {
    backgroundColor: 'transparent',
    animation: false,
    series: bands.length ? [band, dial] : [dial],
  }
}
