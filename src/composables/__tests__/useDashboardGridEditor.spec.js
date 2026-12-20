import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useDashboardGridEditor } from '@/composables/useDashboardGridEditor'

const rect = (left, top, width, height) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
})

const item = (i, x, y, w, h) => ({ i, x, y, w, h })

/** A grid element stand-in, for the element a press starts on. */
function fakeElement(box) {
  const element = { getBoundingClientRect: () => box, setPointerCapture: vi.fn() }
  element.closest = () => element
  return element
}

function pointer(type, clientX, clientY) {
  window.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, clientX, clientY }))
}

// 4 columns of 244 px across 1000 px at the page's top-left, rows of 100 and 30 px, 8 px gaps:
// columns start at 0, 252, 504, 756; rows at 0 and 108.
function setup(layoutItems) {
  const layout = ref(layoutItems)
  const grid = { clientWidth: 1000, getBoundingClientRect: () => rect(0, 0, 1000, 138) }
  const scroller = {
    scrollTop: 0,
    getBoundingClientRect: () => rect(0, 0, 1000, 800),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }
  const flip = vi.fn((mutate) => mutate())
  const onCommit = vi.fn()
  const onResize = vi.fn()
  let editor
  const wrapper = mount(
    defineComponent({
      setup() {
        editor = useDashboardGridEditor({
          grid: ref(grid),
          scroller: ref(scroller),
          layout,
          cols: 4,
          gap: 8,
          flip,
          onCommit,
          onResize,
        })
        return () => h('div')
      },
    }),
  )
  return { editor, layout, flip, onCommit, onResize, wrapper }
}

function press(editor, kind, id, element, clientX, clientY) {
  const start = kind === 'drag' ? editor.startDrag : editor.startResize
  start(
    { button: 0, pointerId: 1, clientX, clientY, currentTarget: element, preventDefault() {} },
    id,
  )
}

const BOARD = [item('a', 0, 0, 1, 1), item('b', 1, 0, 1, 1), item('c', 0, 1, 4, 1)]

describe('useDashboardGridEditor', () => {
  let mounted

  beforeEach(() => {
    vi.stubGlobal('getComputedStyle', () => ({ gridTemplateRows: '100px 30px' }))
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    )
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
  })

  afterEach(() => {
    mounted?.wrapper.unmount()
    vi.unstubAllGlobals()
  })

  it('leaves a press without movement a click', () => {
    mounted = setup(BOARD)
    press(mounted.editor, 'drag', 'a', fakeElement(rect(0, 0, 244, 100)), 50, 20)
    pointer('pointermove', 51, 21)
    pointer('pointerup', 51, 21)

    expect(mounted.editor.active.value).toBeNull()
    expect(mounted.flip).not.toHaveBeenCalled()
    expect(mounted.onCommit).not.toHaveBeenCalled()
  })

  it('drags an element along with the pointer and pushes the one in its way down', () => {
    mounted = setup(BOARD)
    const { editor, layout, flip } = mounted
    press(editor, 'drag', 'a', fakeElement(rect(0, 0, 244, 100)), 50, 20)
    pointer('pointermove', 310, 20)

    expect(editor.active.value).toEqual({ id: 'a', kind: 'drag' })
    expect(editor.box.value).toEqual({ left: 260, top: 0, width: 244, height: 100 })
    expect(layout.value).toEqual([
      item('a', 1, 0, 1, 1),
      item('b', 1, 1, 1, 1),
      item('c', 0, 2, 4, 1),
    ])
    expect(flip).toHaveBeenLastCalledWith(expect.any(Function), { skip: 'a' })
  })

  it('keeps the measured row heights while dragging, rows added since as tall as the element', () => {
    mounted = setup(BOARD)
    press(mounted.editor, 'drag', 'a', fakeElement(rect(0, 0, 244, 100)), 50, 20)
    pointer('pointermove', 310, 20)

    expect(mounted.editor.frozenTracks.value).toEqual(['100px', '30px', '100px'])
  })

  it('commits the layout on release and lets the rows size to content again', () => {
    mounted = setup(BOARD)
    const { editor, layout, onCommit } = mounted
    press(editor, 'drag', 'a', fakeElement(rect(0, 0, 244, 100)), 50, 20)
    pointer('pointermove', 310, 20)
    pointer('pointerup', 310, 20)

    expect(onCommit).toHaveBeenCalledWith(layout.value)
    expect(editor.active.value).toBeNull()
    expect(editor.box.value).toBeNull()
    expect(editor.frozenTracks.value).toBeNull()
  })

  it('resizes to the lines nearest the corner and pushes what it grows over down', () => {
    mounted = setup(BOARD)
    const { editor, layout } = mounted
    press(editor, 'resize', 'b', fakeElement(rect(252, 0, 244, 100)), 496, 100)
    pointer('pointermove', 748, 138)

    expect(editor.active.value).toEqual({ id: 'b', kind: 'resize' })
    expect(editor.box.value).toEqual({ left: 252, top: 0, width: 496, height: 138 })
    expect(layout.value).toEqual([
      item('a', 0, 0, 1, 1),
      item('b', 1, 0, 2, 2),
      item('c', 0, 2, 4, 1),
    ])
  })

  it('reports the height a resize dragged the element to, before committing', () => {
    mounted = setup(BOARD)
    const { editor, onCommit, onResize } = mounted
    press(editor, 'resize', 'b', fakeElement(rect(252, 0, 244, 100)), 496, 100)
    pointer('pointermove', 748, 138)
    pointer('pointerup', 748, 138)

    expect(onResize).toHaveBeenCalledWith('b', 138)
    expect(onResize.mock.invocationCallOrder[0]).toBeLessThan(onCommit.mock.invocationCallOrder[0])
  })

  it('reports no height for a sideways resize that wobbles a few px', () => {
    mounted = setup(BOARD)
    const { editor, onCommit, onResize } = mounted
    press(editor, 'resize', 'b', fakeElement(rect(252, 0, 244, 100)), 496, 100)
    pointer('pointermove', 748, 104)
    pointer('pointerup', 748, 104)

    expect(onResize).not.toHaveBeenCalled()
    expect(onCommit).toHaveBeenCalled()
  })

  it('reports no height for a drag', () => {
    mounted = setup(BOARD)
    press(mounted.editor, 'drag', 'a', fakeElement(rect(0, 0, 244, 100)), 50, 20)
    pointer('pointermove', 310, 200)
    pointer('pointerup', 310, 200)

    expect(mounted.onResize).not.toHaveBeenCalled()
  })

  it('ignores a press with another mouse button', () => {
    mounted = setup(BOARD)
    mounted.editor.startDrag(
      { button: 2, pointerId: 1, clientX: 0, clientY: 0, currentTarget: null },
      'a',
    )
    pointer('pointermove', 300, 20)

    expect(mounted.editor.active.value).toBeNull()
  })
})
