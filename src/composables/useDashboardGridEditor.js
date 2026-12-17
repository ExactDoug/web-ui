import { computed, onBeforeUnmount, shallowRef, toValue } from 'vue'
import {
  cellAt,
  gridGeometry,
  layoutBottom,
  moveLayoutItem,
  resizeLayoutItem,
  sameLayout,
  spanAt,
} from '@/utils/dashboardGridEngine'

/** px the pointer travels before a press becomes a drag, so a click on a header stays a click */
const DRAG_THRESHOLD = 3
/** px from the scroller's top or bottom edge where a drag starts scrolling */
const SCROLL_EDGE = 48
/** px per frame at the very edge */
const SCROLL_STEP = 16
const MIN_BOX = 24
const MIN_EXTRA_ROW = 40
/** px a resize has to change the height by to count; a sideways resize wobbles a little */
const MIN_HEIGHT_CHANGE = 8

function parsePx(tracks) {
  return (tracks.match(/[\d.]+px/g) ?? []).map((track) => parseFloat(track))
}

/**
 * Drag and resize of the elements of a dashboard drawn on a CSS grid (DashboardCanvas).
 *
 * While the pointer is down, the rows keep the heights they had when it went down (`frozenTracks`
 * replaces the content-sized tracks), so the grid does not move under the pointer; the element
 * follows the pointer out of the grid flow (`box`), and its cell in `layout` is the drop target
 * the canvas draws as a placeholder. Releasing commits the layout and lets the rows size to their
 * content again.
 *
 * @param {object} options
 * @param {import('vue').Ref<HTMLElement | null>} options.grid - the grid container
 * @param {import('vue').Ref<HTMLElement | null>} options.scroller - its scrolling ancestor
 * @param {import('vue').Ref<import('@/utils/dashboardGridEngine').GridItem[]>} options.layout
 * @param {import('vue').MaybeRefOrGetter<number>} options.cols
 * @param {number} options.gap - px between tracks
 * @param {(mutate: () => void, options?: { skip?: string }) => void} options.flip
 * @param {(layout: import('@/utils/dashboardGridEngine').GridItem[]) => void} options.onCommit
 * @param {(id: string, height: number) => void} [options.onResize] - on releasing a resize that
 *   changed the element's height: the px height it was dragged to, before onCommit
 */
export function useDashboardGridEditor({
  grid,
  scroller,
  layout,
  cols,
  gap,
  flip,
  onCommit,
  onResize,
}) {
  /** @type {import('vue').ShallowRef<{ id: string, kind: 'drag' | 'resize' } | null>} */
  const active = shallowRef(null)
  /** px, grid-relative: where the active element is drawn while it follows the pointer */
  const box = shallowRef(null)
  /** Row heights (px) measured when the pointer went down, and the height of rows added since. */
  const frozen = shallowRef(null)

  let session = null
  let frame = 0

  const activeItem = () => layout.value.find((item) => item.i === session?.id)

  function rowsFor(count) {
    const { rows, extraRow } = frozen.value
    return Array.from({ length: Math.max(count, rows.length) }, (_, r) => rows[r] ?? extraRow)
  }

  const frozenTracks = computed(() => {
    if (!frozen.value) return null
    return rowsFor(layoutBottom(layout.value)).map((height) => `${height}px`)
  })

  function geometry(item) {
    return gridGeometry({
      width: grid.value.clientWidth,
      cols: toValue(cols),
      // Room below the last row, so an element can be dragged or stretched past it.
      rows: rowsFor(layoutBottom(layout.value) + item.h),
      gap,
    })
  }

  function begin() {
    const item = activeItem()
    const gridEl = grid.value
    if (!item || !gridEl) return false
    const gridRect = gridEl.getBoundingClientRect()
    const rect = session.element.getBoundingClientRect()
    const measured = parsePx(getComputedStyle(gridEl).gridTemplateRows)
    const perRow = (rect.height - (item.h - 1) * gap) / item.h
    session.grabX = session.startX - rect.left
    session.grabY = session.startY - rect.top
    session.toRight = rect.right - session.startX
    session.toBottom = rect.bottom - session.startY
    session.startHeight = rect.height
    session.target = { x: item.x, y: item.y, w: item.w, h: item.h }
    session.started = true
    try {
      session.element.setPointerCapture(session.pointerId)
    } catch {
      // Capture keeps an embedded frame from swallowing the moves; dragging works without it.
    }
    frozen.value = {
      rows: measured.length >= layoutBottom(layout.value) ? measured : [],
      extraRow: Math.max(MIN_EXTRA_ROW, Math.round(perRow)),
    }
    active.value = { id: session.id, kind: session.kind }
    box.value = {
      left: rect.left - gridRect.left,
      top: rect.top - gridRect.top,
      width: rect.width,
      height: rect.height,
    }
    frame = requestAnimationFrame(autoScroll)
    return true
  }

  function evaluate() {
    if (!session?.started) return
    const item = activeItem()
    if (!item || !grid.value) return
    const gridRect = grid.value.getBoundingClientRect()
    const pointerX = session.lastX - gridRect.left
    const pointerY = session.lastY - gridRect.top
    const target = session.target

    if (session.kind === 'drag') {
      const next = { ...box.value, left: pointerX - session.grabX, top: pointerY - session.grabY }
      box.value = next
      const cell = cellAt(geometry(item), next, item.w)
      if (cell.x === target.x && cell.y === target.y) return
      Object.assign(target, cell)
      apply(moveLayoutItem(layout.value, session.id, cell.x, cell.y))
      return
    }

    const next = {
      ...box.value,
      width: Math.max(MIN_BOX, pointerX + session.toRight - box.value.left),
      height: Math.max(MIN_BOX, pointerY + session.toBottom - box.value.top),
    }
    box.value = next
    const span = spanAt(geometry(item), next, item)
    if (span.w === target.w && span.h === target.h) return
    Object.assign(target, span)
    apply(resizeLayoutItem(layout.value, session.id, span.w, span.h))
  }

  function apply(next) {
    if (sameLayout(next, layout.value)) return
    flip(
      () => {
        layout.value = next
      },
      { skip: session.id },
    )
  }

  function autoScroll() {
    frame = requestAnimationFrame(autoScroll)
    const el = scroller.value
    if (!el || !session) return
    const rect = el.getBoundingClientRect()
    let step = 0
    if (session.lastY < rect.top + SCROLL_EDGE) step = session.lastY - (rect.top + SCROLL_EDGE)
    else if (session.lastY > rect.bottom - SCROLL_EDGE)
      step = session.lastY - (rect.bottom - SCROLL_EDGE)
    if (!step) return
    const speed = Math.min(1, Math.abs(step) / SCROLL_EDGE) * SCROLL_STEP
    el.scrollTop += Math.sign(step) * Math.ceil(speed)
  }

  function onPointerMove(event) {
    if (!session || event.pointerId !== session.pointerId) return
    session.lastX = event.clientX
    session.lastY = event.clientY
    if (!session.started) {
      const moved = Math.hypot(event.clientX - session.startX, event.clientY - session.startY)
      if (moved < DRAG_THRESHOLD || !begin()) return
    }
    evaluate()
  }

  function onPointerUp(event) {
    if (!session || event.pointerId !== session.pointerId) return
    const started = session.started
    const height = session.kind === 'resize' && box.value ? Math.round(box.value.height) : null
    const resized = height !== null && Math.abs(height - session.startHeight) >= MIN_HEIGHT_CHANGE
    const id = session.id
    stop()
    if (!started) return
    flip(() => {
      active.value = null
      box.value = null
      frozen.value = null
      if (resized) onResize?.(id, height)
      onCommit(layout.value)
    })
  }

  function stop() {
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerUp)
    scroller.value?.removeEventListener('scroll', evaluate)
    cancelAnimationFrame(frame)
    session = null
  }

  /**
   * @param {PointerEvent} event - on the element or inside it
   * @param {string} id - layout item id
   * @param {'drag' | 'resize'} kind
   */
  function start(event, id, kind) {
    if (session || event.button !== 0) return
    const element = event.currentTarget?.closest?.('[data-flip-key]')
    if (!element) return
    event.preventDefault()
    session = {
      id,
      kind,
      element,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      started: false,
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
    scroller.value?.addEventListener('scroll', evaluate, { passive: true })
  }

  onBeforeUnmount(stop)

  return {
    active,
    box,
    frozenTracks,
    startDrag: (event, id) => start(event, id, 'drag'),
    startResize: (event, id) => start(event, id, 'resize'),
  }
}
