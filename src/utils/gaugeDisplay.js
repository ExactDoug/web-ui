import { formatWithMultiplier } from '@/utils/chartTheme'
import { getStatusHexColor } from '@/utils/objectUtils'

/** Legacy GaugeConfig gauge types. */
export const GAUGE_TYPE = { DIAL: 0, BAR: 1, TEXT: 2, CIRCULAR: 3 }

/** Legacy GaugeColorMode. */
export const GAUGE_COLOR_MODE = { ZONE: 0, CUSTOM: 1, THRESHOLD: 2, DATA_SOURCE: 3 }

const RED = 4
const YELLOW = 1
const GREEN = 0

/**
 * @param {object} cfg - gauge widget config
 * @returns {{ min: number, max: number }}
 */
export function gaugeRange(cfg) {
  const min = cfg.minValue ?? 0
  const max = cfg.maxValue ?? 100
  return { min, max: max > min ? max : min + 100 }
}

/** Where `value` sits in the range, 0 to 1. */
export function rangeFraction(value, { min, max }) {
  return Math.min(1, Math.max(0, (value - min) / (max - min)))
}

/**
 * Zones as fractions of the range, in legacy order (red, yellow, green, yellow, red between min,
 * the four zone limits and max). A zone that does not start below its end is left out.
 *
 * @returns {{ from: number, to: number, color: string }[]}
 */
export function zoneBands(cfg, range) {
  const limits = [
    range.min,
    cfg.leftRedZone ?? 0,
    cfg.leftYellowZone ?? 0,
    cfg.rightYellowZone ?? 0,
    cfg.rightRedZone ?? 0,
    range.max,
  ]
  const statuses = [RED, YELLOW, GREEN, YELLOW, RED]
  const bands = []
  statuses.forEach((status, i) => {
    if (!(limits[i] < limits[i + 1])) return
    const from = rangeFraction(limits[i], range)
    const to = rangeFraction(limits[i + 1], range)
    if (to > from) bands.push({ from, to, color: getStatusHexColor(status) })
  })
  return bands
}

function zoneColorAt(fraction, bands) {
  const band = bands.find((b) => fraction >= b.from && (fraction < b.to || b.to === 1))
  return band?.color ?? getStatusHexColor(GREEN)
}

/**
 * Value text color, and the fill color outside zone mode.
 *
 * @param {{ value: number, color?: string, thresholdSeverity?: number }} item
 * @returns {string}
 */
export function gaugeItemColor(item, cfg, range) {
  switch (cfg.colorMode ?? GAUGE_COLOR_MODE.ZONE) {
    case GAUGE_COLOR_MODE.CUSTOM:
      return cfg.customColor || '#000000'
    case GAUGE_COLOR_MODE.THRESHOLD:
      return getStatusHexColor(item.thresholdSeverity ?? GREEN)
    case GAUGE_COLOR_MODE.DATA_SOURCE:
      return item.color
    default:
      return zoneColorAt(rangeFraction(item.value, range), zoneBands(cfg, range))
  }
}

/**
 * The filled part of a bar or ring, from the range start to the value. Zone mode shows every
 * zone the value passes, as legacy draws it; the other modes fill in one color.
 *
 * @returns {{ from: number, to: number, color: string }[]}
 */
export function gaugeFillSegments(item, cfg, range) {
  const end = rangeFraction(item.value, range)
  if (end <= 0) return []
  if ((cfg.colorMode ?? GAUGE_COLOR_MODE.ZONE) !== GAUGE_COLOR_MODE.ZONE) {
    return [{ from: 0, to: end, color: gaugeItemColor(item, cfg, range) }]
  }
  return zoneBands(cfg, range)
    .filter((b) => b.from < end)
    .map((b) => ({ ...b, to: Math.min(b.to, end) }))
}

/**
 * Scale marks at a step of 1, 2 or 5 times a power of ten, at most `maxCount` steps over the
 * range.
 *
 * @returns {{ value: number, fraction: number, label: string }[]}
 */
export function rulerTicks(min, max, maxCount) {
  const span = max - min
  if (!(span > 0) || !(maxCount >= 1)) return []
  const raw = span / maxCount
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= raw * (1 - 1e-9))
  const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9))
  const first = Math.ceil(min / step - 1e-9) * step

  const ticks = []
  for (let i = 0; i <= maxCount + 1; i++) {
    const value = Number((first + i * step).toFixed(decimals))
    if (value > max + step * 1e-9) break
    ticks.push({
      value,
      fraction: (value - min) / span,
      label: Math.abs(value) >= 10000 ? formatWithMultiplier(value) : value.toFixed(decimals),
    })
  }
  return ticks
}
