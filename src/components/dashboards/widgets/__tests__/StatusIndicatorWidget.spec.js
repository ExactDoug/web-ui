import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, h, toValue } from 'vue'
import { getStatusInfo } from '@/utils/objectUtils'

let captured
let dciRows

vi.mock('@/queries/useObjectQueries', () => ({
  useObjectsByIds: (ids, options) => {
    captured = { ...captured, ids, options }
    // As a partial document read through the dashboard: the summary, name and status included.
    return { objectsById: computed(() => new Map([[42, { id: 42, name: 'core-sw', status: 4 }]])) }
  },
  useDciValues: (items, options) => {
    captured = { ...captured, dciItems: items, dciOptions: options }
    return { valueOf: (item) => dciRows[`${item.objectId}:${item.dciId}`] ?? null }
  },
}))
vi.mock('@/api/demoDashboardStorage', () => ({ isDemoDashboardId: () => false }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
// The cells' nav bindings import the app router, which would pull in the whole route table.
vi.mock('@/router', () => ({ default: { resolve: () => ({ href: '#' }) } }))

const StatusIndicatorWidget = (
  await import('@/components/dashboards/widgets/StatusIndicatorWidget.vue')
).default
const { provideDashboardContext } = await import('@/composables/useDashboardContext')

function mountWidget(
  dashboardId,
  config = { elements: [{ objectId: 42, label: '' }], labelType: 2 },
) {
  const Host = defineComponent({
    setup() {
      if (dashboardId) provideDashboardContext({ dashboardId, contextObjectId: null })
      return () =>
        h(StatusIndicatorWidget, { widget: { id: 'w1', type: 'status-indicator', config } })
    },
  })
  return mount(Host)
}

function shapeColors(wrapper) {
  return wrapper.findAll('.si-shape').map((s) => s.element.style.background)
}

function cssColor(hex) {
  const el = document.createElement('div')
  el.style.background = hex
  return el.style.background
}

beforeEach(() => {
  captured = {}
  dciRows = {}
})

describe('StatusIndicatorWidget', () => {
  // Legacy StatusIndicatorElement reads its objects through the dashboard since netxms c7e812ee2d.
  it('reads its objects through the dashboard it is on', () => {
    const wrapper = mountWidget(1234)

    expect(toValue(captured.ids)).toEqual([42])
    expect(toValue(captured.options.delegate)).toBe(1234)
    expect(wrapper.text()).toContain('core-sw')
  })

  it('reads them directly outside a dashboard', () => {
    mountWidget(null)

    expect(toValue(captured.options.delegate)).toBe(0)
  })

  it("colors a DCI item by its active threshold's severity, not by its node", () => {
    dciRows = {
      '42:7': {
        description: 'Host interface 4BIF state',
        hasActiveThreshold: true,
        threshold: { currentSeverity: 3 },
      },
      '42:8': { description: 'Tuxedo domain state', hasActiveThreshold: false },
    }
    const wrapper = mountWidget(1234, {
      elements: [
        { type: 1, objectId: 42, dciId: 7, label: '' },
        { type: 1, objectId: 42, dciId: 8, label: 'Tuxedo' },
        { type: 1, objectId: 42, dciId: 9, label: 'Gone' },
      ],
      labelType: 1,
      fullColorRange: true,
    })

    expect(toValue(captured.dciItems)).toEqual([
      { objectId: 42, dciId: 7 },
      { objectId: 42, dciId: 8 },
      { objectId: 42, dciId: 9 },
    ])
    expect(toValue(captured.dciOptions.delegate)).toBe(1234)
    expect(toValue(captured.ids)).toEqual([])
    expect(shapeColors(wrapper)).toEqual(
      [3, 0, 5].map((status) => cssColor(getStatusInfo(status).color)),
    )
    expect(wrapper.findAll('.si-label').map((l) => l.text())).toEqual([
      'Host interface 4BIF state',
      'Tuxedo',
      'Gone',
    ])
  })

  it('shows anything but Normal as Critical without the full color range, as legacy', () => {
    dciRows = { '42:8': { hasActiveThreshold: false } }
    const wrapper = mountWidget(1234, {
      elements: [
        { type: 1, objectId: 42, dciId: 8 },
        { type: 1, objectId: 42, dciId: 9 },
      ],
    })

    expect(shapeColors(wrapper)).toEqual([0, 4].map((s) => cssColor(getStatusInfo(s).color)))
  })

  it('draws no label without a label type, as legacy', () => {
    const wrapper = mountWidget(1234, { elements: [{ type: 0, objectId: 42 }] })

    expect(wrapper.find('.si-label').exists()).toBe(false)
    expect(wrapper.find('.si-cell').attributes('title')).toBe('core-sw: Critical')
  })
})
