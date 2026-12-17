/**
 * @param {object | object[]} nodeOrNodes - a tree node (with .children) or an array of nodes
 * @returns {object[]}
 */
export function collectDescendantDashboards(nodeOrNodes) {
  const nodes = Array.isArray(nodeOrNodes) ? nodeOrNodes : (nodeOrNodes?.children ?? [])
  const result = []
  for (const node of nodes) {
    if (node.class === 'Dashboard') result.push(node)
    if (node.children?.length) result.push(...collectDescendantDashboards(node.children))
  }
  return result
}

/**
 * @param {object | object[]} nodeOrNodes - a tree node (with .children) or an array of nodes
 * @returns {object[]}
 */
export function collectDescendantGroups(nodeOrNodes) {
  const nodes = Array.isArray(nodeOrNodes) ? nodeOrNodes : (nodeOrNodes?.children ?? [])
  const result = []
  for (const node of nodes) {
    if (node.class === 'DashboardGroup') result.push(node)
    if (node.children?.length) result.push(...collectDescendantGroups(node.children))
  }
  return result
}

/** grid-layout-plus needs `i` (string id) in addition to x, y, w, h. */
export function widgetsToLayout(widgets) {
  return widgets.map((w) => ({ i: String(w.id), x: w.x, y: w.y, w: w.w, h: w.h }))
}

export function mergeLayout(widgets, layout) {
  const posMap = Object.fromEntries(layout.map((item) => [item.i, item]))
  return widgets.map((w) => {
    const pos = posMap[String(w.id)]
    // Same object when unmoved, so the widget does not re-render.
    if (!pos || (pos.x === w.x && pos.y === w.y && pos.w === w.w && pos.h === w.h)) return w
    return { ...w, x: pos.x, y: pos.y, w: pos.w, h: pos.h }
  })
}

/** px; must match the gap the canvas renders with. */
const ROW_GAP = 8

/** Floor for a row holding a card-chrome widget; inline widgets (labels, separators) have none. */
const MIN_CARD_ROW = 60

// Row fill states, in rank order: a fill pass only ever raises a row's state.
const FILL_UNTOUCHED = 0
const FILL_CONTENT = 1
const FILL_CLAIMABLE = 2
const FILL_GROWS = 3

/** The WebAPI emits layout flags as either a boolean or the string 'true'/'false'. */
function layoutBool(value, fallback) {
  if (value === true || value === 'true') return true
  if (value === false || value === 'false') return false
  return fallback
}

/** Missing means it grabs, as in legacy. */
export function grabsVerticalSpace(widget) {
  return layoutBool(widget.raw?.layout?.grabVerticalSpace, true)
}

function layoutNum(value, fallback) {
  if (value == null || value === '') return fallback
  const n = Number(value)
  return Number.isNaN(n) ? fallback : n
}

/** Track of a filling row the other rows left nothing; the canvas drops it with its gap. */
export const COLLAPSED_ROW = '0px'

/**
 * Legacy DashboardLayout.layout: when the rows that do not fill ask for more than the board has,
 * every row taller than an even share gives up height, in row order, until they fit.
 *
 * @param {number[]} sizes - px per row; changed in place
 * @param {number} availableHeight - px, gaps included
 * @returns {boolean} true when they asked for more; legacy then leaves the filling rows nothing
 */
function shrinkToFit(sizes, availableHeight) {
  const room = availableHeight - ROW_GAP * (sizes.length - 1)
  let extra = sizes.reduce((sum, size) => sum + size, 0) - room
  if (extra <= 0) return false
  const share = room / sizes.length
  for (let r = 0; r < sizes.length && extra > 0; r++) {
    if (sizes[r] <= share) continue
    const delta = Math.min(sizes[r] - share, extra)
    sizes[r] = Math.floor(sizes[r] - delta)
    extra -= delta
  }
  return true
}

/**
 * `grid-template-rows` tracks reproducing the legacy client's DashboardLayout.java, which sizes
 * each row separately: `grabVerticalSpace` rows share the leftover height, the rest take their
 * heightHint or preferred height (more when their content needs it). grid-layout-plus has one
 * uniform row height, so view mode uses a CSS grid instead. The fill passes and where
 * `heightHint` applies mirror the legacy layout.
 *
 * @param {Array} widgets - internal widget shape ({ y, h, type, raw.layout })
 * @param {(widget: object) => boolean} isInline - true for widgets drawn without card chrome
 * @param {object} [options]
 * @param {boolean} [options.scrollable] - scrollable boards ignore grab and stack fixed rows
 * @param {(widget: object) => number} [options.preferredHeight] - px an element without a
 *   heightHint asks for when it does not fill (any element, on a scrollable board)
 * @param {(widget: object) => boolean} [options.fitsContent] - true when its content may need
 *   more than that, so the row grows with it
 * @param {number} [options.availableHeight] - px of a board that is not scrollable; 0 while
 *   unmeasured, when rows that do not fill keep their full height
 * @param {boolean} [options.editing] - rows that fill keep a card's floor, so every element
 *   stays in reach; when viewing they have none and, as in legacy, get COLLAPSED_ROW when the
 *   other rows take the whole board
 * @returns {string[]} one CSS track per row, top to bottom
 */
export function computeRowTracks(
  widgets,
  isInline,
  {
    scrollable = false,
    preferredHeight = () => 300,
    fitsContent = () => false,
    availableHeight = 0,
    editing = false,
  } = {},
) {
  const rowCount = (widgets ?? []).reduce((max, w) => Math.max(max, w.y + w.h), 0)
  if (rowCount <= 0) return []

  const rowsOf = (w) => {
    const rows = []
    for (let i = 0; i < w.h; i++) {
      const r = w.y + i
      if (r >= 0 && r < rowCount) rows.push(r)
    }
    return rows
  }

  if (scrollable) {
    // Nothing fills: each row is as tall as the tallest of its heightHints and preferred heights.
    const sizes = Array.from({ length: rowCount }, () => 0)
    const grows = Array.from({ length: rowCount }, () => false)
    for (const w of widgets) {
      const hint = layoutNum(w.raw?.layout?.heightHint, -1)
      const inline = isInline(w)
      // A label without a hint is as tall as its text.
      if (hint <= 0 && inline) continue
      const height = hint > 0 ? hint : preferredHeight(w)
      const perRow = Math.floor((height - (w.h - 1) * ROW_GAP) / w.h)
      for (const r of rowsOf(w)) {
        sizes[r] = Math.max(sizes[r], perRow, inline ? 0 : MIN_CARD_ROW)
        if (hint <= 0 && fitsContent(w)) grows[r] = true
      }
    }
    return sizes.map((size, r) => {
      if (!size) return 'auto'
      return grows[r] ? `minmax(${size}px, auto)` : `${size}px`
    })
  }

  const floors = Array.from({ length: rowCount }, () => 0)
  const hints = Array.from({ length: rowCount }, () => 0)
  const fill = Array.from({ length: rowCount }, () => FILL_UNTOUCHED)

  const entries = (widgets ?? []).map((w) => {
    const grab = grabsVerticalSpace(w)
    const hint = layoutNum(w.raw?.layout?.heightHint, -1)
    // A label without a hint is as tall as its text.
    const asks = grab ? 0 : hint > 0 ? hint : isInline(w) ? 0 : preferredHeight(w)
    return {
      widget: w,
      grab,
      rows: rowsOf(w),
      // A multi-row span swallows the gaps between its rows, so the height has to be
      // split across the rows net of them.
      perRowHint: asks > 0 ? Math.floor((asks - (w.h - 1) * ROW_GAP) / w.h) : 0,
    }
  })

  for (const { widget, rows, perRowHint } of entries) {
    const inline = isInline(widget)
    for (const r of rows) {
      if (!inline) floors[r] = Math.max(floors[r], MIN_CARD_ROW)
      if (perRowHint > 0) hints[r] = Math.max(hints[r], perRowHint)
    }
  }

  for (const { grab, rows } of entries) {
    if (grab && rows.length === 1) fill[rows[0]] = FILL_GROWS
  }
  for (const { grab, rows } of entries) {
    if (!grab) for (const r of rows) if (fill[r] < FILL_GROWS) fill[r] = FILL_CONTENT
  }
  for (const { grab, rows } of entries) {
    if (grab && rows.length > 1) {
      for (const r of rows) if (fill[r] === FILL_UNTOUCHED) fill[r] = FILL_CLAIMABLE
    }
  }
  for (const { grab, rows } of entries) {
    if (!grab || rows.length <= 1) continue
    const claimable = rows.filter((r) => fill[r] >= FILL_CLAIMABLE)
    if (claimable.length) for (const r of claimable) fill[r] = FILL_GROWS
    else if (rows.length) fill[rows[0]] = FILL_GROWS
  }

  const squeezed = availableHeight > 0 && shrinkToFit(hints, availableHeight)

  return fill.map((state, r) => {
    if (state === FILL_GROWS) {
      if (editing) return `minmax(${floors[r]}px, 1fr)`
      return squeezed && !hints[r] ? COLLAPSED_ROW : `minmax(${hints[r]}px, 1fr)`
    }
    const min = Math.max(hints[r], floors[r])
    return min > 0 ? `minmax(${min}px, auto)` : 'auto'
  })
}

/**
 * Parses computeRowTracks() output, so the two must change together. When false, edit mode
 * (grid-layout-plus, uniform rows) lays out the same as view mode.
 *
 * @param {string[]} tracks - output of computeRowTracks()
 * @returns {boolean}
 */
export function hasContentSizedRows(tracks) {
  return (tracks ?? []).some((track) => !track.endsWith('1fr)'))
}

/** px; one line of label text, for a content-sized row */
const AUTO_ROW_ESTIMATE = 32

/**
 * Height of a board laid out on scrollable tracks, for an element that embeds it: legacy sizes
 * an embedded dashboard to its own preferred height.
 *
 * @param {string[]} tracks - output of computeRowTracks() for a scrollable board
 * @returns {number} px, the gaps between rows included
 */
export function tracksHeight(tracks) {
  if (!tracks?.length) return 0
  const rows = tracks.map((track) => Number(/(\d+)px/.exec(track)?.[1] ?? AUTO_ROW_ESTIMATE))
  return rows.reduce((sum, height) => sum + height, 0) + (rows.length - 1) * ROW_GAP
}
