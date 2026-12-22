/**
 * Geometry of the VLAN overlay: a line's stripes, its color chips and the marks where a VLAN
 * stops. Everything is in graph coordinates.
 */
import { fanEndpoint } from './networkMapParallelLinks'
import { CHIP_LINE_WIDTH, CHIP_THICKNESS } from './networkMapVlans'

const CHIP_SQUARE = 8
const CHIP_SQUARE_GAP = 1
const CHIP_PADDING = 3
/** Between a chip and the node or bend it follows. */
const CHIP_INSET = 12
/** Between a mark and a label on the same line. */
const MARK_GAP = 4

const STOP_LENGTH = 18
const STOP_OVERHANG = 6
const STOP_STEP = 24

const round2 = (v) => Math.round(v * 100) / 100

function direction(a, b) {
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  if (length < 0.001) return { x: 1, y: 0, length: 0 }
  return { x: (b.x - a.x) / length, y: (b.y - a.y) / length, length }
}

/**
 * The line `offset` to the side of the one through the nodes and bends, along each stretch's
 * normal (-uy, ux), from outline to outline.
 *
 * @param {{ x: number, y: number }[]} points - node centre, bends, node centre
 * @param {number} offset
 * @param {{ source: object, target: object }} shapes - node outlines, as fanEndpoint takes them
 * @returns {{ x: number, y: number }[]}
 */
export function offsetLine(points, offset, shapes) {
  const last = points.length - 1
  const start = fanEndpoint(points[0], points[1], offset, 'source', shapes.source)
  const end = fanEndpoint(points[last - 1], points[last], offset, 'target', shapes.target)
  const line = [{ x: points[0].x + start.x, y: points[0].y + start.y }]
  for (let i = 1; i < last; i++) {
    const u = direction(points[i - 1], points[i])
    const v = direction(points[i], points[i + 1])
    // Both stretches' offset lines cross on the bisector; the cap keeps a hairpin finite.
    const scale = offset / Math.max(1 + u.x * v.x + u.y * v.y, 0.3)
    line.push({
      x: points[i].x - (u.y + v.y) * scale,
      y: points[i].y + (u.x + v.x) * scale,
    })
  }
  line.push({ x: points[last].x + end.x, y: points[last].y + end.y })
  return line
}

function stretches(line) {
  let at = 0
  return line.slice(1).map((point, i) => {
    const u = direction(line[i], point)
    const stretch = { from: at, to: at + u.length, start: line[i], u }
    at = stretch.to
    return stretch
  })
}

const lineLength = (parts) => parts.at(-1).to

function stretchAt(parts, distance) {
  return parts.find((part) => distance <= part.to) ?? parts.at(-1)
}

function pointAt(part, distance) {
  const d = distance - part.from
  return { x: part.start.x + part.u.x * d, y: part.start.y + part.u.y * d }
}

const angleOf = (u) => (Math.atan2(u.y, u.x) * 180) / Math.PI

function toPath(line) {
  return line.map((p, i) => `${i ? 'L' : 'M'} ${round2(p.x)} ${round2(p.y)}`).join(' ')
}

/**
 * VLANs keep their order however the link was stored: it follows the line from its upper node to
 * its lower one, so the first is on the left, and on top of a level line. The slant keeps a line
 * that is level but for a few pixels from turning over.
 */
function laneSign(points) {
  const a = points[0]
  const b = points.at(-1)
  return (b.y - a.y) * 0.97 - (b.x - a.x) * 0.26 >= 0 ? 1 : -1
}

export function chipLength(count) {
  return count * (CHIP_SQUARE + CHIP_SQUARE_GAP) - CHIP_SQUARE_GAP + CHIP_PADDING * 2
}

/**
 * Where labels lie on a line, as distances along it. Marks go beside them, not underneath.
 *
 * @param {object[]} parts - from stretches()
 * @param {{ x: number, y: number, width: number, height: number }[]} boxes - centred on x, y
 * @returns {{ from: number, to: number }[]}
 */
function coveredSpans(parts, boxes) {
  const spans = []
  for (const { from, to, start, u } of parts) {
    for (const box of boxes) {
      const dx = box.x - start.x
      const dy = box.y - start.y
      const across = Math.abs(dy * u.x - dx * u.y)
      const w = box.width / 2
      const h = box.height / 2
      if (across > Math.abs(u.y) * w + Math.abs(u.x) * h + CHIP_THICKNESS / 2) continue
      const at = from + dx * u.x + dy * u.y
      const half = Math.abs(u.x) * w + Math.abs(u.y) * h
      if (at + half > from && at - half < to) spans.push({ from: at - half, to: at + half })
    }
  }
  return spans
}

/**
 * The first place for a mark at `at` or beyond it that no label covers.
 * @param {number} way - 1 = towards the target, -1 = towards the source
 */
function clearOf(spans, at, half, way) {
  const reach = half + MARK_GAP
  for (let tries = 0; tries <= spans.length; tries++) {
    const hit = spans.find((span) => at + reach > span.from && at - reach < span.to)
    if (!hit) break
    at = way > 0 ? hit.to + reach + 0.01 : hit.from - reach - 0.01
  }
  return at
}

/**
 * Chips near both ends, after each bend and at `spacing` along a long stretch. A stretch too
 * short for one gets none, and none comes within `gap` of another.
 *
 * @param {{ x: number, y: number }[]} line - outline to outline
 * @param {number} length - of a chip
 * @param {{ chipSpacing: number, chipGap: number }} settings
 * @param {{ x: number, y: number, width: number, height: number }[]} [labels] - to keep clear of
 * @returns {{ at: number, part: object }[]} distance of each chip's middle along the line
 */
export function placeChips(line, length, { chipSpacing, chipGap }, labels = []) {
  const parts = stretches(line)
  const total = lineLength(parts)
  const spans = coveredSpans(parts, labels)
  const half = length / 2
  const chips = []
  const place = (wanted, way) => {
    const at = clearOf(spans, wanted, half, way)
    const part = stretchAt(parts, at)
    if (at - half < part.from || at + half > part.to) return
    if (chips.some((chip) => Math.abs(chip.at - at) < length + chipGap)) return
    chips.push({ at, part })
  }
  if (parts.length === 1 && total < (length + CHIP_INSET) * 2 + chipGap) {
    place(total / 2, 1)
  } else {
    place(CHIP_INSET + half, 1)
    place(total - CHIP_INSET - half, -1)
  }
  for (const part of parts.slice(1)) place(part.from + CHIP_INSET + half, 1)
  for (const part of parts) {
    for (let at = part.from + chipSpacing; at < part.to; at += chipSpacing) place(at, 1)
  }
  return chips.sort((a, b) => a.at - b.at)
}

/** Reads left to right, or top to bottom on an upright stretch. */
function chipFigure({ at, part }, lanes, total, colorOf) {
  const { x, y } = pointAt(part, at)
  const angle = angleOf(part.u)
  const turn = angle > 90 ? -180 : angle <= -89.9 ? 180 : 0
  const nearTarget = at > total / 2
  const length = chipLength(lanes.length)
  return {
    x: round2(x),
    y: round2(y),
    angle: round2(angle + turn),
    length,
    thickness: CHIP_THICKNESS,
    squares: lanes.map((lane, i) => ({
      id: lane.id,
      x: -length / 2 + CHIP_PADDING + i * (CHIP_SQUARE + CHIP_SQUARE_GAP),
      size: CHIP_SQUARE,
      color: colorOf(lane.id),
      blocked: lane.blocked,
      absent: lane.end === (nearTarget ? 'source' : 'target'),
    })),
  }
}

/**
 * Where VLANs configured at one end only stop: short of the end without them, one behind the
 * other, and clear of the bends.
 * @returns {Map<number, { at: number, part: object }>} by VLAN id
 */
function stopPoints(line, lanes, labels) {
  const parts = stretches(line)
  const spans = coveredSpans(parts, labels)
  const total = lineLength(parts)
  const stops = new Map()
  for (const end of ['source', 'target']) {
    const own = lanes.filter((lane) => lane.end === end)
    if (!own.length) continue
    const inset = Math.min(60, total * 0.2)
    const step = Math.min(STOP_STEP, (total * 0.35) / own.length)
    // The block lies on the side the VLAN comes from.
    const back = end === 'source' ? -1 : 1
    const middle = (at) => at + (back * STOP_LENGTH) / 2
    const free = clearOf(
      spans,
      middle(end === 'source' ? total - inset : inset),
      STOP_LENGTH / 2,
      back,
    )
    own.forEach((lane, i) => {
      let at = free - (back * STOP_LENGTH) / 2 + back * i * step
      const part = stretchAt(parts, at)
      if (part.u.length > STOP_LENGTH) {
        if (end === 'source') at = Math.max(at, part.from + STOP_LENGTH)
        else at = Math.min(at, part.to - STOP_LENGTH)
      }
      stops.set(lane.id, { at, part })
    })
  }
  return stops
}

/** `line` from its start to `distance` along `center`, or from there to its end. */
function cutLine(line, center, stop, keep, offset) {
  const parts = stretches(center)
  const index = parts.findIndex((part) => part.from === stop.part.from)
  const p = pointAt(stop.part, stop.at)
  const { u } = stop.part
  const cut = { x: p.x - u.y * offset, y: p.y + u.x * offset }
  return keep === 'start' ? [...line.slice(0, index + 1), cut] : [cut, ...line.slice(index + 1)]
}

/**
 * @param {object} args
 * @param {string} args.id - edge id
 * @param {{ x: number, y: number }[]} args.points - node centre, bends, node centre
 * @param {{ source: object, target: object }} args.shapes - node outlines
 * @param {number} args.fanOffset
 * @param {ReturnType<import('./networkMapVlans').vlanLineStyle>} args.style
 * @param {(id: number) => string} args.colorOf
 * @param {{ chipSpacing: number, chipGap: number }} args.settings
 * @param {object[]} [args.labels] - label boxes on the map
 * @returns {object} what NetworkMapVlanLinks draws
 */
export function vlanLineFigure({
  id,
  points,
  shapes,
  fanOffset,
  style,
  colorOf,
  settings,
  labels = [],
}) {
  const center = offsetLine(points, fanOffset, shapes)
  const { lanes, stripeWidth, width } = style
  const figure = { id, width, stripes: [], edges: [], stops: [], chips: [], line: null }

  if (style.mode === 'chips') {
    const total = lineLength(stretches(center))
    const blocked = lanes.filter((lane) => lane.blocked).length
    figure.line = {
      d: toPath(center),
      width: CHIP_LINE_WIDTH,
      blocked: blocked > 0,
      partlyBlocked: blocked > 0 && blocked < lanes.length,
    }
    figure.chips = placeChips(center, chipLength(lanes.length), settings, labels).map((chip) =>
      chipFigure(chip, lanes, total, colorOf),
    )
    return figure
  }

  const sign = laneSign(points)
  const stops = stopPoints(center, lanes, labels)
  lanes.forEach((lane, i) => {
    const across = sign * ((lanes.length - 1) / 2 - i) * stripeWidth
    let line = offsetLine(points, fanOffset + across, shapes)
    const stop = stops.get(lane.id)
    if (stop) line = cutLine(line, center, stop, lane.end === 'source' ? 'start' : 'end', across)
    figure.stripes.push({
      id: lane.id,
      d: toPath(line),
      width: stripeWidth,
      color: colorOf(lane.id),
      blocked: lane.blocked,
    })
    if (stop) {
      const p = pointAt(stop.part, stop.at)
      figure.stops.push({
        id: lane.id,
        x: round2(p.x),
        y: round2(p.y),
        // Local +x points the way the VLAN comes from its own end.
        angle: round2(angleOf(stop.part.u) + (lane.end === 'source' ? 0 : 180)),
        length: STOP_LENGTH,
        half: width / 2 + STOP_OVERHANG,
        lineHalf: width / 2,
        color: colorOf(lane.id),
      })
    }
  })
  if (style.outline) {
    const edge = (lanes.length * stripeWidth) / 2 + 0.5
    figure.edges = [-edge, edge].map((side) => toPath(offsetLine(points, fanOffset + side, shapes)))
  }
  return figure
}
