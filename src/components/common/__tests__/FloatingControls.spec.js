import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import FloatingControls from '../FloatingControls.vue'

function mountControls(props = {}) {
  return mount(FloatingControls, {
    props: { storageKey: 'widget:w-1', label: 'Alarm controls', ...props },
    slots: { default: '<input class="slot-control" />' },
    global: { plugins: [PrimeVue], directives: { tooltip: {} } },
  })
}

beforeEach(() => {
  localStorage.clear()
})

describe('FloatingControls', () => {
  it('opens while forced, without remembering it', async () => {
    const wrapper = mountControls()
    expect(wrapper.find('.slot-control').exists()).toBe(false)

    await wrapper.setProps({ forceOpen: true })
    expect(wrapper.find('.slot-control').exists()).toBe(true)
    wrapper.unmount()

    expect(mountControls().find('.slot-control').exists()).toBe(false)
  })

  it('carries a dot only while collapsed', async () => {
    const wrapper = mountControls({ badge: true })
    expect(wrapper.find('.fc-badge').exists()).toBe(true)

    await wrapper.find('button[aria-label="Show controls"]').trigger('click')
    expect(wrapper.find('.fc-badge').exists()).toBe(false)
    expect(wrapper.find('[role="toolbar"]').attributes('aria-label')).toBe('Alarm controls')
  })
})
