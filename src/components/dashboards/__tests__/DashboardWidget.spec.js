import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'

vi.mock('@/components/dashboards/widgetRegistry', () => ({
  WIDGET_COMPONENTS: { 'embedded-dashboard': { render: () => null } },
}))

const DashboardWidget = (await import('@/components/dashboards/DashboardWidget.vue')).default

function mountWidget({ type = 'embedded-dashboard', title = '', editMode = false } = {}) {
  return mount(DashboardWidget, {
    props: { widget: { id: 'w1', type, config: { title }, raw: {} }, editMode },
    global: { plugins: [PrimeVue] },
  })
}

const isFrameless = (wrapper) => wrapper.find('.dashboard-widget').classes('is-frameless')

describe('DashboardWidget frame', () => {
  it('draws none around an untitled embedded dashboard, whose elements have their own', () => {
    expect(isFrameless(mountWidget())).toBe(true)
  })

  it('keeps it around a titled one, which it then marks as a group', () => {
    expect(isFrameless(mountWidget({ title: 'ATM' }))).toBe(false)
  })

  it('keeps it while editing, where the header is the drag handle', () => {
    expect(isFrameless(mountWidget({ editMode: true }))).toBe(false)
  })

  it('keeps it around other elements', () => {
    expect(isFrameless(mountWidget({ type: 'status-map' }))).toBe(false)
  })
})
