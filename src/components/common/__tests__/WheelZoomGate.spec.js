import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import WheelZoomGate from '../WheelZoomGate.vue'
import { provideWheelZoomGate, useWheelZoomGate } from '@/composables/useWheelZoomGate'

const Page = defineComponent({
  props: { scrolls: { type: Boolean, default: false } },
  setup(props, { slots }) {
    provideWheelZoomGate(() => props.scrolls)
    return () => h('div', slots.default())
  },
})

/** Stands in for a chart or map library listening on its own container. */
function mountGated({ scrolls, count = 1 }) {
  const seen = []
  const wrapper = mount(Page, {
    props: { scrolls },
    attachTo: document.body,
    slots: {
      default: () =>
        Array.from({ length: count }, (_, i) =>
          h(WheelZoomGate, () =>
            h('div', { class: `lib lib-${i}`, onWheel: (event) => seen.push(event) }),
          ),
        ),
    },
  })
  return { wrapper, seen }
}

function wheel(wrapper, selector, init = {}) {
  const event = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true, ...init })
  wrapper.find(selector).element.dispatchEvent(event)
  return event
}

const hints = (wrapper) => wrapper.findAll('.wheel-zoom-gate__hint')

// Once per file: a fresh fake clock restarts performance.now(), which the gesture timing keeps.
beforeAll(() => vi.useFakeTimers())
afterAll(() => vi.useRealTimers())

beforeEach(() => {
  // Each test starts a new scroll gesture.
  vi.advanceTimersByTime(10_000)
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('WheelZoomGate', () => {
  it('passes every wheel through when the page does not scroll', async () => {
    const { wrapper, seen } = mountGated({ scrolls: false })
    const event = wheel(wrapper, '.lib')
    await nextTick()
    expect(seen).toHaveLength(1)
    expect(event.defaultPrevented).toBe(false)
    expect(hints(wrapper)).toHaveLength(0)
    wrapper.unmount()
  })

  it('keeps a plain wheel from the library on a scrolling page and shows the hint', async () => {
    const { wrapper, seen } = mountGated({ scrolls: true })
    const event = wheel(wrapper, '.lib')
    await nextTick()
    expect(seen).toHaveLength(0)
    // Left to the browser, which scrolls the page.
    expect(event.defaultPrevented).toBe(false)
    expect(hints(wrapper)).toHaveLength(1)
    expect(hints(wrapper)[0].text()).toMatch(/^(Ctrl|Cmd) \+ scroll to zoom$/)
    wrapper.unmount()
  })

  it.each([{ ctrlKey: true }, { metaKey: true }])(
    'lets %o through to the library and keeps the browser from zooming the page',
    async (modifier) => {
      const { wrapper, seen } = mountGated({ scrolls: true })
      const event = wheel(wrapper, '.lib', modifier)
      await nextTick()
      expect(seen).toHaveLength(1)
      expect(event.defaultPrevented).toBe(true)
      expect(hints(wrapper)).toHaveLength(0)
      wrapper.unmount()
    },
  )

  it('hides the hint again', async () => {
    const { wrapper } = mountGated({ scrolls: true })
    wheel(wrapper, '.lib')
    await nextTick()
    expect(hints(wrapper)).toHaveLength(1)
    vi.advanceTimersByTime(1600)
    await nextTick()
    expect(hints(wrapper)).toHaveLength(0)
    wrapper.unmount()
  })

  it('shows the hint where a scroll starts, not on each widget it passes over', async () => {
    const { wrapper } = mountGated({ scrolls: true, count: 2 })
    wheel(wrapper, '.lib-0')
    vi.advanceTimersByTime(100)
    wheel(wrapper, '.lib-1')
    await nextTick()
    const shown = hints(wrapper)
    expect(shown).toHaveLength(1)
    expect(wrapper.findAll('.wheel-zoom-gate')[0].find('.wheel-zoom-gate__hint').exists()).toBe(
      true,
    )

    vi.advanceTimersByTime(2000)
    wheel(wrapper, '.lib-1')
    await nextTick()
    expect(wrapper.findAll('.wheel-zoom-gate')[1].find('.wheel-zoom-gate__hint').exists()).toBe(
      true,
    )
    wrapper.unmount()
  })
})

describe('provideWheelZoomGate', () => {
  function readGate(outer, inner) {
    let value
    const Probe = defineComponent({
      setup() {
        value = useWheelZoomGate()
        return () => null
      },
    })
    const Inner = defineComponent({
      setup() {
        if (inner !== undefined) provideWheelZoomGate(inner)
        return () => h(Probe)
      },
    })
    const Outer = defineComponent({
      setup() {
        if (outer !== undefined) provideWheelZoomGate(outer)
        return () => h(Inner)
      },
    })
    mount(Outer).unmount()
    return value.value
  }

  it('is off outside any scrolling page', () => {
    expect(readGate(undefined, undefined)).toBe(false)
  })

  it('stays on below a scrolling page, whatever a nested page says', () => {
    expect(readGate(true, false)).toBe(true)
    expect(readGate(false, true)).toBe(true)
    expect(readGate(false, false)).toBe(false)
  })
})
