import { afterEach, describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import { provideNaturalHeight, useNaturalHeight } from '../useNaturalHeight'

// Sizes stand in for the elements: jsdom has no layout.
const card = ref({ offsetHeight: 400 })
const scroller = ref({ clientHeight: 300 })
const content = ref({ offsetHeight: 1000 })

let resized
globalThis.ResizeObserver = class {
  constructor(callback) {
    resized = callback
  }
  observe() {}
  disconnect() {}
}
afterEach(() => {
  card.value = { offsetHeight: 400 }
  scroller.value = { clientHeight: 300 }
  content.value = { offsetHeight: 1000 }
})

const Consumer = defineComponent({
  setup() {
    useNaturalHeight(scroller, content)
  },
  render: () => h('div'),
})

function mountInWidget() {
  const report = vi.fn()
  const Widget = defineComponent({
    setup() {
      provideNaturalHeight(card, report)
    },
    render: () => h(Consumer),
  })
  return { wrapper: mount(Widget), report }
}

describe('useNaturalHeight', () => {
  it('reports the card height that shows the content whole', async () => {
    const { report } = mountInWidget()
    await nextTick()
    // 100 px of chrome around the 300 px scroller, plus the 1000 px content.
    expect(report).toHaveBeenLastCalledWith(1100)
  })

  it('reports the same height whatever the row gives the card', async () => {
    const { report } = mountInWidget()
    await nextTick()
    card.value = { offsetHeight: 900 }
    scroller.value = { clientHeight: 800 }
    await nextTick()
    resized()
    expect(report).toHaveBeenLastCalledWith(1100)
    expect(report.mock.calls.filter(([px]) => px === 1100)).toHaveLength(1)
  })

  it('follows the content when it changes size', async () => {
    const { report } = mountInWidget()
    await nextTick()
    content.value.offsetHeight = 500
    resized()
    expect(report).toHaveBeenLastCalledWith(600)
  })

  it('reports nothing for content that only fills what it gets', async () => {
    const { report } = mountInWidget()
    await nextTick()
    content.value = null
    await nextTick()
    expect(report).toHaveBeenLastCalledWith(null)
  })

  it('withdraws the height when the widget goes', async () => {
    const { wrapper, report } = mountInWidget()
    await nextTick()
    wrapper.unmount()
    expect(report).toHaveBeenLastCalledWith(null)
  })

  it('does nothing outside a dashboard widget', () => {
    expect(() => mount(Consumer)).not.toThrow()
  })
})
