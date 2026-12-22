import { describe, it, expect } from 'vitest'
import { chipLength, offsetLine, placeChips, vlanLineFigure } from '@/utils/networkMapVlanDrawing'
import { DEFAULT_VLAN_SETTINGS, vlanLineStyle } from '@/utils/networkMapVlans'

const R = 20
const outline = { kind: 'ellipse', halfW: R, halfH: R }
const shapes = { source: outline, target: outline }
const pt = (x, y) => ({ x, y })
const chipSettings = { chipSpacing: 400, chipGap: 120 }

function figure(
  source,
  target,
  { points = [pt(0, 0), pt(600, 0)], blocked = false, ...rest } = {},
) {
  const settings = { ...DEFAULT_VLAN_SETTINGS, ...rest.settings }
  return vlanLineFigure({
    id: 'e',
    points,
    shapes,
    fanOffset: 0,
    style: vlanLineStyle(
      { source, target, blocked },
      { settings, portVlans: { data: [], voice: null } },
      { quietPorts: true, endMarks: true },
    ),
    colorOf: (id) => `c${id}`,
    settings,
    labels: rest.labels,
  })
}

/** `M x y L x y` -> points */
const pathPoints = (d) =>
  d
    .split(/[ML]/)
    .filter(Boolean)
    .map((p) => p.trim().split(/\s+/).map(Number))
const firstY = (stripe) => pathPoints(stripe.d)[0][1]
const firstX = (stripe) => pathPoints(stripe.d)[0][0]

describe('offsetLine', () => {
  it('runs from outline to outline', () => {
    const [a, b] = offsetLine([pt(0, 0), pt(200, 0)], 0, shapes)
    expect(a.x).toBeCloseTo(R)
    expect(b.x).toBeCloseTo(200 - R)
  })

  it('keeps its distance from the line around a bend', () => {
    const [, corner] = offsetLine([pt(0, 0), pt(200, 0), pt(200, 200)], 5, shapes)
    expect(corner.x).toBeCloseTo(195)
    expect(corner.y).toBeCloseTo(5)
  })

  it('stays finite where the line turns back on itself', () => {
    const [, corner] = offsetLine([pt(0, 0), pt(200, 0), pt(10, 1)], 5, shapes)
    expect(Math.hypot(corner.x - 200, corner.y)).toBeLessThan(40)
  })
})

describe('placeChips', () => {
  const length = chipLength(4)
  const at = (line, settings = chipSettings, labels) =>
    placeChips(line, length, settings, labels).map((chip) => Math.round(chip.at))

  it('puts one near each end and more along a long line', () => {
    const chips = at([pt(0, 0), pt(1000, 0)])
    expect(chips[0]).toBe(Math.round(12 + length / 2))
    expect(chips.at(-1)).toBe(Math.round(1000 - 12 - length / 2))
    expect(chips).toContain(400)
  })

  it('puts a single one in the middle of a short line, and none where it does not fit', () => {
    expect(at([pt(0, 0), pt(150, 0)])).toEqual([75])
    expect(at([pt(0, 0), pt(length - 2, 0)])).toEqual([])
  })

  it('keeps chips apart by the set gap', () => {
    const chips = at([pt(0, 0), pt(900, 0)], { chipSpacing: 100, chipGap: 120 })
    for (let i = 1; i < chips.length; i++) {
      expect(chips[i] - chips[i - 1]).toBeGreaterThanOrEqual(Math.floor(length + 120))
    }
  })

  it('puts one after a bend, wholly on that stretch', () => {
    const chips = placeChips([pt(0, 0), pt(500, 0), pt(500, 500)], length, chipSettings)
    const after = chips.find((chip) => chip.part.u.y === 1)
    expect(after.at).toBeCloseTo(500 + 12 + length / 2)
  })

  it('moves inwards past a label on the line, and ignores one beside it', () => {
    const line = [pt(0, 0), pt(1000, 0)]
    const label = { x: 40, y: 0, width: 60, height: 16 }
    const [first] = placeChips(line, length, chipSettings, [label])
    expect(first.at - length / 2).toBeGreaterThan(70)
    expect(at(line, chipSettings, [{ ...label, y: 40 }])).toEqual(at(line))
  })
})

describe('vlanLineFigure stripes', () => {
  it('puts the lowest VLAN on the left of a line going down, however it is stored', () => {
    for (const points of [
      [pt(0, 0), pt(0, 400)],
      [pt(0, 400), pt(0, 0)],
    ]) {
      const xs = figure([1, 2, 3], null, { points }).stripes.map(firstX)
      expect(xs).toEqual([-3, 0, 3])
    }
  })

  it('puts the lowest VLAN on top of a level line, however it is stored', () => {
    for (const points of [
      [pt(0, 0), pt(400, 0)],
      [pt(400, 0), pt(0, 0)],
    ]) {
      expect(figure([1, 2, 3], null, { points }).stripes.map(firstY)).toEqual([-3, 0, 3])
    }
  })

  it('has two outline edges just outside the stripes, and none on a single VLAN', () => {
    const { edges } = figure([1, 2], null)
    expect(edges.map((d) => Math.abs(pathPoints(d)[0][1]))).toEqual([3.5, 3.5])
    expect(figure([1], null).edges).toEqual([])
  })

  it('marks every stripe of a blocked link', () => {
    const { stripes } = figure([1, 2], [1, 2], { blocked: true })
    expect(stripes.every((stripe) => stripe.blocked)).toBe(true)
  })

  it('stops a VLAN short of the end without it, with a block that comes from its own end', () => {
    const { stripes, stops } = figure([1, 2], [1])
    expect(stops).toHaveLength(1)
    const [stop] = stops
    expect(stop).toMatchObject({ id: 2, angle: 0, half: 10, lineHalf: 4, color: 'c2' })
    const ends = stripes.map((stripe) => pathPoints(stripe.d).at(-1)[0])
    expect(ends[0]).toBeCloseTo(580, 0)
    expect(ends[1]).toBeCloseTo(stop.x)
    expect(stop.x).toBeLessThan(560)

    const other = figure([1], [1, 2])
    expect(other.stops[0].angle).toBe(180)
    expect(firstX(other.stripes[1])).toBeCloseTo(other.stops[0].x)
    expect(other.stops[0].x).toBeLessThan(200)
  })

  it('lines several stops up without overlap, clear of a label', () => {
    const label = { x: 540, y: 0, width: 60, height: 16 }
    const xs = figure([1, 2, 3], [], { labels: [label] }).stops.map((stop) => stop.x)
    expect(Math.max(...xs)).toBeLessThan(510)
    expect(xs[0] - xs[1]).toBeGreaterThanOrEqual(18)
    expect(xs[1] - xs[2]).toBeGreaterThanOrEqual(18)
  })

  it('keeps the bends of a stripe that stops after them', () => {
    const points = [pt(0, 0), pt(300, 0), pt(300, 400)]
    const { stripes, stops } = figure([1, 2], [1], { points })
    expect(pathPoints(stripes[1].d)).toHaveLength(3)
    expect(stops[0].angle).toBe(90)
  })
})

describe('vlanLineFigure chips', () => {
  const settings = { chipsAbove: 2 }

  it('draws one line with chips instead of stripes', () => {
    const chips = figure([1, 2, 3], [1, 2, 3], { settings })
    expect(chips.stripes).toEqual([])
    expect(chips.line).toMatchObject({ width: 4, blocked: false, partlyBlocked: false })
    expect(chips.chips[0].squares.map((square) => square.color)).toEqual(['c1', 'c2', 'c3'])
  })

  it('shows the missing VLAN on the chip at the end without it', () => {
    const { chips } = figure([1, 2, 3], [1, 3], { settings })
    const absent = chips.map((chip) => chip.squares.filter((s) => s.absent).map((s) => s.id))
    expect(absent[0]).toEqual([])
    expect(absent.at(-1)).toEqual([2])
  })

  it('never turns a chip upside down', () => {
    for (const end of [pt(-600, 10), pt(600, 10), pt(0, 600), pt(0, -600), pt(-400, -400)]) {
      const { chips } = figure([1, 2, 3], null, { settings, points: [pt(0, 0), end] })
      expect(chips.length).toBeGreaterThan(0)
      for (const chip of chips) {
        expect(chip.angle).toBeGreaterThan(-90)
        expect(chip.angle).toBeLessThanOrEqual(90)
      }
    }
  })
})
