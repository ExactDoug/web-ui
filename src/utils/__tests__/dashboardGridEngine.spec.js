import { describe, it, expect } from 'vitest'
import {
  cellAt,
  compactLayout,
  gridGeometry,
  layoutBottom,
  moveLayoutItem,
  resizeLayoutItem,
  sameLayout,
  spanAt,
} from '@/utils/dashboardGridEngine'

const item = (i, x, y, w, h) => ({ i, x, y, w, h })
const positions = (layout) => Object.fromEntries(layout.map(({ i, x, y }) => [i, [x, y]]))

describe('compactLayout', () => {
  it('floats an item up into the gap above it', () => {
    const layout = compactLayout([item('a', 0, 0, 12, 1), item('b', 0, 3, 6, 1)])
    expect(positions(layout)).toEqual({ a: [0, 0], b: [0, 1] })
  })

  it('pushes an overlapping item below the one before it', () => {
    const layout = compactLayout([item('a', 0, 0, 6, 2), item('b', 3, 1, 6, 1)])
    expect(positions(layout).b).toEqual([3, 2])
  })

  it('keeps the input order and leaves the input alone', () => {
    const input = [item('b', 0, 2, 12, 1), item('a', 0, 0, 12, 1)]
    const layout = compactLayout(input)
    expect(layout.map((entry) => entry.i)).toEqual(['b', 'a'])
    expect(input[0].y).toBe(2)
  })
})

describe('moveLayoutItem', () => {
  it('pushes the row it is dropped on down', () => {
    const layout = [item('a', 0, 0, 6, 1), item('b', 6, 0, 6, 1), item('c', 0, 1, 12, 1)]
    expect(positions(moveLayoutItem(layout, 'c', 0, 0))).toEqual({
      a: [0, 1],
      b: [6, 1],
      c: [0, 0],
    })
  })

  it('swaps with the item below when moved down onto it', () => {
    const layout = [item('a', 0, 0, 12, 1), item('b', 0, 1, 12, 1)]
    expect(positions(moveLayoutItem(layout, 'a', 0, 1))).toEqual({ a: [0, 1], b: [0, 0] })
  })

  it('floats back up when dropped below everything', () => {
    const layout = [item('a', 0, 0, 6, 1), item('b', 6, 0, 6, 1)]
    expect(positions(moveLayoutItem(layout, 'b', 0, 5))).toEqual({ a: [0, 0], b: [0, 1] })
  })

  it('returns the layout unchanged for an unknown id', () => {
    const layout = [item('a', 0, 0, 6, 1)]
    expect(moveLayoutItem(layout, 'zz', 0, 3)).toEqual(layout)
  })
})

describe('resizeLayoutItem', () => {
  it('pushes the items it grows over down', () => {
    const layout = [item('a', 0, 0, 6, 1), item('b', 0, 1, 6, 1)]
    const resized = resizeLayoutItem(layout, 'a', 6, 2)
    expect(resized[0]).toMatchObject({ w: 6, h: 2 })
    expect(positions(resized).b).toEqual([0, 2])
  })
})

describe('layoutBottom / sameLayout', () => {
  it('counts the rows a layout occupies', () => {
    expect(layoutBottom([item('a', 0, 1, 6, 3), item('b', 6, 0, 6, 1)])).toBe(4)
    expect(layoutBottom([])).toBe(0)
  })

  it('compares positions and sizes', () => {
    const layout = [item('a', 0, 0, 6, 1)]
    expect(sameLayout(layout, [item('a', 0, 0, 6, 1)])).toBe(true)
    expect(sameLayout(layout, [item('a', 0, 1, 6, 1)])).toBe(false)
  })
})

// 4 columns of 244 px across 1000 px; rows of 100, 30 and 300 px; 8 px gaps.
describe('grid hit testing', () => {
  const geometry = gridGeometry({ width: 1000, cols: 4, rows: [100, 30, 300], gap: 8 })

  it('lays out the lines of rows of different heights', () => {
    expect(geometry.colStarts).toEqual([0, 252, 504, 756])
    expect(geometry.rowStarts).toEqual([0, 108, 146])
    expect(geometry.rowEnds).toEqual([100, 138, 446])
  })

  it('drops an item on the lines nearest its top-left corner', () => {
    expect(cellAt(geometry, { left: 300, top: 120 }, 1)).toEqual({ x: 1, y: 1 })
    expect(cellAt(geometry, { left: 300, top: 140 }, 1)).toEqual({ x: 1, y: 2 })
  })

  it('keeps a wide item inside the columns', () => {
    expect(cellAt(geometry, { left: 900, top: 0 }, 3)).toEqual({ x: 1, y: 0 })
  })

  it('snaps a resized item to the lines nearest its bottom-right corner', () => {
    expect(spanAt(geometry, { left: 0, top: 0, width: 250, height: 140 }, { x: 0, y: 0 })).toEqual({
      w: 1,
      h: 2,
    })
    expect(
      spanAt(geometry, { left: 252, top: 108, width: 1000, height: 10 }, { x: 1, y: 1 }),
    ).toEqual({ w: 3, h: 1 })
  })
})
