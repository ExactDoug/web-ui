/**
 * Layout rules of the dashboard editor: how a dragged or resized element pushes the others and
 * how the grid closes gaps. They follow grid-layout-plus (vertical compaction, push-down on
 * collision), so the editor rearranges a board the way that library did.
 *
 * @typedef {{ i: string, x: number, y: number, w: number, h: number }} GridItem
 */

/**
 * @param {GridItem} a
 * @param {GridItem} b
 */
function collides(a, b) {
  if (a === b) return false
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

function firstCollision(items, item) {
  return items.find((other) => collides(other, item))
}

function byRowThenColumn(items) {
  return [...items].sort((a, b) => a.y - b.y || a.x - b.x)
}

/**
 * @param {GridItem[]} layout
 * @returns {number} rows the layout occupies
 */
export function layoutBottom(layout) {
  return (layout ?? []).reduce((max, item) => Math.max(max, item.y + item.h), 0)
}

/**
 * Floats every item up as far as it goes, in row-then-column order, and pushes an item that
 * would overlap one placed before it down below that one.
 *
 * @param {GridItem[]} layout
 * @returns {GridItem[]} new items, in the input order
 */
export function compactLayout(layout) {
  const items = layout.map((item) => ({ ...item }))
  const placed = []
  for (const item of byRowThenColumn(items)) {
    while (item.y > 0 && !firstCollision(placed, item)) item.y--
    let hit
    while ((hit = firstCollision(placed, item))) item.y = hit.y + hit.h
    placed.push(item)
  }
  return items
}

/** Mutates `items`. `moved` guards a cascade against moving one item twice. */
function moveItem(items, item, x, y, isUserAction, moved) {
  const movingUp = y != null && item.y > y
  if (x != null) item.x = x
  if (y != null) item.y = y
  moved.add(item)

  // Nearest collision first, so a cascade keeps the order of what it pushes.
  const sorted = byRowThenColumn(items)
  if (movingUp) sorted.reverse()
  for (const other of sorted.filter((candidate) => collides(candidate, item))) {
    if (moved.has(other)) continue
    // Moving up past an item swaps only once a quarter of it is passed, so a swap does not flicker.
    if (item.y > other.y && item.y - other.y > other.h / 4) continue
    moveAway(items, item, other, isUserAction, moved)
  }
}

/** Puts `itemToMove` above `collidesWith` when it fits there, otherwise one row down. */
function moveAway(items, collidesWith, itemToMove, isUserAction, moved) {
  if (isUserAction) {
    const probe = { ...itemToMove, y: Math.max(collidesWith.y - itemToMove.h, 0) }
    if (!firstCollision(items, probe)) {
      moveItem(items, itemToMove, null, probe.y, false, moved)
      return
    }
  }
  moveItem(items, itemToMove, null, itemToMove.y + 1, false, moved)
}

/**
 * The layout after the user drops item `id` at column `x`, row `y`.
 *
 * @param {GridItem[]} layout
 * @param {string} id
 * @param {number} x
 * @param {number} y
 * @returns {GridItem[]}
 */
export function moveLayoutItem(layout, id, x, y) {
  const items = layout.map((item) => ({ ...item }))
  const item = items.find((candidate) => candidate.i === id)
  if (!item) return items
  moveItem(items, item, x, y, true, new Set())
  return compactLayout(items)
}

/**
 * The layout after item `id` takes `w` columns and `h` rows.
 *
 * @param {GridItem[]} layout
 * @param {string} id
 * @param {number} w
 * @param {number} h
 * @returns {GridItem[]}
 */
export function resizeLayoutItem(layout, id, w, h) {
  return compactLayout(layout.map((item) => (item.i === id ? { ...item, w, h } : item)))
}

/**
 * @param {GridItem[]} a
 * @param {GridItem[]} b
 */
export function sameLayout(a, b) {
  if (a.length !== b.length) return false
  return a.every((item, index) => {
    const other = b[index]
    return (
      item.i === other.i &&
      item.x === other.x &&
      item.y === other.y &&
      item.w === other.w &&
      item.h === other.h
    )
  })
}

function nearestIndex(positions, value) {
  let best = 0
  for (let index = 1; index < positions.length; index++) {
    if (Math.abs(positions[index] - value) < Math.abs(positions[best] - value)) best = index
  }
  return best
}

/**
 * Pixel geometry of a grid with equal columns and rows of the given heights.
 *
 * @param {{ width: number, cols: number, rows: number[], gap: number }} grid
 */
export function gridGeometry({ width, cols, rows, gap }) {
  const colWidth = (width - (cols - 1) * gap) / cols
  const colStarts = Array.from({ length: cols }, (_, index) => index * (colWidth + gap))
  const rowStarts = []
  let top = 0
  for (const height of rows) {
    rowStarts.push(top)
    top += height + gap
  }
  return {
    cols,
    colStarts,
    colEnds: colStarts.map((start) => start + colWidth),
    rowStarts,
    rowEnds: rowStarts.map((start, index) => start + rows[index]),
  }
}

/**
 * The cell a dragged item lands in: the column and row lines nearest its top-left corner.
 *
 * @param {ReturnType<typeof gridGeometry>} geometry
 * @param {{ left: number, top: number }} box - px from the grid's top-left corner
 * @param {number} w - columns the item spans
 * @returns {{ x: number, y: number }}
 */
export function cellAt(geometry, { left, top }, w) {
  const x = Math.min(nearestIndex(geometry.colStarts, left), Math.max(geometry.cols - w, 0))
  return { x, y: nearestIndex(geometry.rowStarts, top) }
}

/**
 * The span a resized item snaps to: the column and row lines nearest its bottom-right corner.
 *
 * @param {ReturnType<typeof gridGeometry>} geometry
 * @param {{ left: number, top: number, width: number, height: number }} box - px, grid-relative
 * @param {{ x: number, y: number }} cell - where the item starts
 * @returns {{ w: number, h: number }}
 */
export function spanAt(geometry, { left, top, width, height }, { x, y }) {
  const w = nearestIndex(geometry.colEnds.slice(x), left + width) + 1
  const h = nearestIndex(geometry.rowEnds.slice(y), top + height) + 1
  return { w, h }
}
