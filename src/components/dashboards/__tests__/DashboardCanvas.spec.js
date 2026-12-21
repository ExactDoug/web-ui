import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import Tooltip from 'primevue/tooltip'

// Reads the current route.
vi.mock('@/components/common/FullScreenButton.vue', () => ({ default: { render: () => null } }))
// The grid stubs still render their slots so a test can reach the widget stub inside.
vi.mock('@/components/dashboards/DashboardWidget.vue', () => ({
  default: { name: 'DashboardWidgetStub', render: () => null },
}))
vi.mock('@/components/dashboards/WidgetPropertiesDialog.vue', () => ({
  default: { render: () => null },
}))
vi.mock('grid-layout-plus', () => {
  const passThrough = {
    inheritAttrs: false,
    setup:
      (_, { slots }) =>
      () =>
        slots.default?.(),
  }
  return { GridLayout: passThrough, GridItem: passThrough }
})

/** Reports a size for the grid area, the way the browser would after layout. */
let resizeGridArea
globalThis.ResizeObserver = class {
  constructor(callback) {
    resizeGridArea = (height, width = 1200) => callback([{ contentRect: { height, width } }])
  }
  observe() {}
  disconnect() {}
}

const DashboardCanvas = (await import('@/components/dashboards/DashboardCanvas.vue')).default

const DASHBOARD = { id: 1, name: 'Demo', cols: 12, widgets: [] }

function dashboardWithRows(h, extra = {}) {
  return {
    ...DASHBOARD,
    ...extra,
    widgets: [{ id: 'w1', type: 'label', x: 0, y: 0, w: 12, h, config: {}, raw: {} }],
  }
}

function mountCanvas({ dashboard = DASHBOARD, editMode = true } = {}) {
  return mount(DashboardCanvas, {
    props: { dashboard, editMode },
    global: {
      plugins: [PrimeVue],
      directives: { tooltip: Tooltip },
      stubs: { DashboardEmptyState: true },
    },
  })
}

function buttonLabelled(wrapper, label) {
  return wrapper.findAll('button').find((b) => b.text() === label)
}

describe('DashboardCanvas add-widget panel', () => {
  it('closes when edit mode is discarded', async () => {
    const wrapper = mountCanvas()
    await buttonLabelled(wrapper, 'Add Widget').trigger('click')
    expect(wrapper.find('.add-widget-panel').exists()).toBe(true)

    await buttonLabelled(wrapper, 'Discard').trigger('click')
    expect(wrapper.emitted('discard')).toHaveLength(1)
    // The parent leaves edit mode in response to `discard`.
    await wrapper.setProps({ editMode: false })

    expect(wrapper.find('.add-widget-panel').exists()).toBe(false)
  })

  it('closes when edit mode ends after a save', async () => {
    const wrapper = mountCanvas()
    await buttonLabelled(wrapper, 'Add Widget').trigger('click')
    await buttonLabelled(wrapper, 'Save').trigger('click')
    await wrapper.setProps({ editMode: false })

    expect(wrapper.find('.add-widget-panel').exists()).toBe(false)
  })

  it('stays closed when edit mode is entered again', async () => {
    const wrapper = mountCanvas()
    await buttonLabelled(wrapper, 'Add Widget').trigger('click')
    await wrapper.setProps({ editMode: false })
    await wrapper.setProps({ editMode: true })

    expect(wrapper.find('.add-widget-panel').exists()).toBe(false)
  })
})

// A 600px grid area fits 8 rows at the 60px row floor plus the 8px gap (8 * 68 = 544).
describe('DashboardCanvas on a board taller than the screen', () => {
  async function mountSized(dashboard, { editMode = true, height = 600 } = {}) {
    const wrapper = mountCanvas({ dashboard, editMode })
    resizeGridArea(height)
    await wrapper.vm.$nextTick()
    return wrapper
  }

  it('scrolls in edit mode, so a handle pushed past the fold can still be reached', async () => {
    const wrapper = await mountSized(dashboardWithRows(20))
    expect(wrapper.find('.grid-area').classes()).toContain('grid-area--scrollable')
  })

  it('does not scroll a non-scrollable board in view mode', async () => {
    const wrapper = await mountSized(dashboardWithRows(20), { editMode: false })
    expect(wrapper.find('.grid-area').classes()).not.toContain('grid-area--scrollable')
  })

  it('warns that the rows below the fold are cut off when viewing', async () => {
    const wrapper = await mountSized(dashboardWithRows(20))
    expect(wrapper.find('.overflow-notice').text()).toContain('Scrollable Content')
  })

  it('does not warn while every row fits', async () => {
    const wrapper = await mountSized(dashboardWithRows(8))
    expect(wrapper.find('.overflow-notice').exists()).toBe(false)
  })

  it('does not warn on a scrollable board', async () => {
    const wrapper = await mountSized(dashboardWithRows(20, { scrollable: true }))
    expect(wrapper.find('.overflow-notice').exists()).toBe(false)
  })

  it('does not warn in view mode', async () => {
    const wrapper = await mountSized(dashboardWithRows(20), { editMode: false })
    expect(wrapper.find('.overflow-notice').exists()).toBe(false)
  })

  it('does not warn before the grid area has been measured', () => {
    const wrapper = mountCanvas({ dashboard: dashboardWithRows(20) })
    expect(wrapper.find('.overflow-notice').exists()).toBe(false)
  })
})

describe('DashboardCanvas widget config changes', () => {
  const STATUS_MAP_BOARD = {
    ...DASHBOARD,
    widgets: [
      {
        id: 'w1',
        type: 'status-map',
        x: 0,
        y: 0,
        w: 12,
        h: 4,
        config: { objectId: 7, displayMode: 'flat' },
        raw: { data: { objectId: 7 }, layout: {} },
      },
    ],
  }

  async function pickGrouped(wrapper) {
    wrapper
      .findComponent({ name: 'DashboardWidgetStub' })
      .vm.$emit('update-config', 'w1', { displayMode: 'grouped' })
    await wrapper.vm.$nextTick()
  }

  it('keeps the change for the next save', async () => {
    const wrapper = mountCanvas({ dashboard: STATUS_MAP_BOARD })
    await pickGrouped(wrapper)
    await buttonLabelled(wrapper, 'Save').trigger('click')

    const [saved] = wrapper.emitted('save')[0]
    expect(saved[0].config.displayMode).toBe('grouped')
    expect(saved[0].raw.data).toMatchObject({ objectId: 7, displayMode: 'grouped' })
  })

  it('drops the change on discard', async () => {
    const wrapper = mountCanvas({ dashboard: STATUS_MAP_BOARD })
    await pickGrouped(wrapper)
    await buttonLabelled(wrapper, 'Discard').trigger('click')
    await buttonLabelled(wrapper, 'Save').trigger('click')

    const [saved] = wrapper.emitted('save')[0]
    expect(saved[0].config.displayMode).toBe('flat')
  })
})

describe('DashboardCanvas edit mode on the view grid', () => {
  const label = (id, y) => ({ id, type: 'label', x: 0, y, w: 12, h: 1, config: {}, raw: {} })
  const card = (id, y) => ({ id, type: 'status-map', x: 0, y, w: 12, h: 2, config: {}, raw: {} })
  const board = (...widgets) => ({ ...DASHBOARD, widgets })

  function savedPositions(wrapper) {
    const [saved] = wrapper.emitted('save').at(-1)
    return Object.fromEntries(saved.map((w) => [w.id, w.y]))
  }

  it('sizes rows as in view mode, so it has no notice about rows evening out', () => {
    const title = { ...label('w1', 0), raw: { layout: { grabVerticalSpace: false } } }
    const wrapper = mountCanvas({ dashboard: board(title, card('w2', 1)) })
    expect(wrapper.find('.static-grid').exists()).toBe(true)
    expect(wrapper.find('.static-grid').attributes('style')).toContain('auto')
    expect(wrapper.find('.reflow-notice').exists()).toBe(false)
  })

  it('keeps the widgets mounted when editing starts', async () => {
    const wrapper = mountCanvas({ dashboard: board(label('w1', 0)), editMode: false })
    const before = wrapper.findComponent({ name: 'DashboardWidgetStub' }).vm
    await wrapper.setProps({ editMode: true })

    const after = wrapper.findComponent({ name: 'DashboardWidgetStub' })
    expect(after.vm).toBe(before)
    expect(after.vm.$attrs['edit-mode']).toBe(true)
  })

  it('closes the gaps of the board when editing starts', async () => {
    const wrapper = mountCanvas({
      dashboard: board(label('w1', 0), label('w2', 3)),
      editMode: false,
    })
    await wrapper.setProps({ editMode: true })
    await buttonLabelled(wrapper, 'Save').trigger('click')

    expect(savedPositions(wrapper)).toEqual({ w1: 0, w2: 1 })
  })

  it('closes the gap a removed widget leaves', async () => {
    const wrapper = mountCanvas({
      dashboard: board(label('w1', 0), label('w2', 1), label('w3', 2)),
    })
    wrapper.findAllComponents({ name: 'DashboardWidgetStub' })[1].vm.$emit('remove', 'w2')
    await buttonLabelled(wrapper, 'Save').trigger('click')

    expect(savedPositions(wrapper)).toEqual({ w1: 0, w3: 1 })
  })
})

describe('DashboardCanvas when the rows that do not fill take the whole board', () => {
  // A filling alarm viewer above a status map and a status chart that do not fill.
  const fixed = { layout: { grabVerticalSpace: false } }
  const BOARD = {
    ...DASHBOARD,
    cols: 1,
    widgets: [
      { id: 'alarms', type: 'alarm-viewer', x: 0, y: 0, w: 1, h: 1, config: {}, raw: {} },
      { id: 'map', type: 'status-map', x: 0, y: 1, w: 1, h: 1, config: {}, raw: fixed },
      { id: 'chart', type: 'status-chart', x: 0, y: 2, w: 1, h: 1, config: {}, raw: fixed },
    ],
  }

  const widgetStubs = (wrapper) => wrapper.findAllComponents({ name: 'DashboardWidgetStub' })
  const drawnIds = (wrapper) => widgetStubs(wrapper).map((stub) => stub.vm.$attrs.widget.id)

  /** A 1150 px board; the map reports its whole tile grid. */
  async function mountReported({ editMode = false, mapHeight = 1100 } = {}) {
    const wrapper = mountCanvas({ dashboard: BOARD, editMode })
    resizeGridArea(1150)
    await wrapper.vm.$nextTick()
    const map = widgetStubs(wrapper).find((stub) => stub.vm.$attrs.widget.id === 'map')
    map.vm.$emit('natural-height', 'map', mapHeight)
    await wrapper.vm.$nextTick()
    return wrapper
  }

  it('drops the filling element and its row, as legacy leaves it nothing', async () => {
    const wrapper = await mountReported()
    expect(drawnIds(wrapper)).toEqual(['map', 'chart'])
    const style = wrapper.find('.static-grid').attributes('style')
    expect(style).toContain('grid-template-rows: minmax(834px, auto) minmax(300px, auto);')
  })

  it('moves the rows below up into the dropped row', async () => {
    const wrapper = await mountReported()
    const [mapCell] = wrapper.findAll('.static-grid-item')
    expect(mapCell.attributes('style')).toContain('grid-row: 1 / span 1')
  })

  it('keeps the filling element while the map fits', async () => {
    const wrapper = await mountReported({ mapHeight: 400 })
    expect(drawnIds(wrapper)).toEqual(['alarms', 'map', 'chart'])
  })

  it('keeps the filling element in reach while editing', async () => {
    const wrapper = await mountReported({ editMode: true })
    expect(drawnIds(wrapper)).toEqual(['alarms', 'map', 'chart'])
  })
})

describe('DashboardCanvas resizing an element', () => {
  const element = (id, layout) => ({
    id,
    type: 'embedded-dashboard',
    x: 0,
    y: 0,
    w: 12,
    h: 1,
    config: {},
    raw: { layout },
  })

  function pointer(target, type, clientY) {
    const event = new Event(type, { bubbles: true })
    target.dispatchEvent(Object.assign(event, { button: 0, pointerId: 1, clientX: 0, clientY }))
  }

  /** Drags the element's resize corner 200 px down, then saves. */
  async function resizedHint(widget, extra = {}) {
    vi.stubGlobal('requestAnimationFrame', () => 1)
    vi.stubGlobal('cancelAnimationFrame', () => {})
    const wrapper = mountCanvas({ dashboard: { ...DASHBOARD, ...extra, widgets: [widget] } })
    pointer(wrapper.find('.grid-item-resizer').element, 'pointerdown', 0)
    pointer(window, 'pointermove', 200)
    pointer(window, 'pointerup', 200)
    await buttonLabelled(wrapper, 'Save').trigger('click')
    vi.unstubAllGlobals()
    const [saved] = wrapper.emitted('save').at(-1)
    return saved[0].raw.layout.heightHint
  }

  it('sets the height hint of an element with a fixed height, which legacy keeps to', async () => {
    const hint = await resizedHint(element('w1', { grabVerticalSpace: false, heightHint: 250 }))
    expect(hint).toBe(200)
  })

  it('sets one on an element at its preferred height', async () => {
    expect(await resizedHint(element('w1', { grabVerticalSpace: false }))).toBe(200)
  })

  it('leaves an element that fills its row without one', async () => {
    expect(await resizedHint(element('w1', {}))).toBeUndefined()
  })

  it('sets one on any element of a scrollable board', async () => {
    expect(await resizedHint(element('w1', {}), { scrollable: true })).toBe(200)
  })
})
