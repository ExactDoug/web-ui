import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { reactive } from 'vue'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { useLayout } from '@/composables/useLayout'

const route = reactive({ name: 'network-maps', params: { mapId: '604' }, query: {}, meta: {} })
vi.mock('vue-router', () => ({ useRoute: () => route }))
vi.mock('@/composables/useNavTarget', () => ({
  useNavTarget: () => ({ linkBindings: () => ({ href: '/network-maps/604?fullscreen=1' }) }),
}))

const FullScreenButton = (await import('../FullScreenButton.vue')).default

enableAutoUnmount(afterEach)

const tooltip = {}
const mountButton = () =>
  mount(FullScreenButton, { global: { plugins: [PrimeVue], directives: { tooltip } } })

describe('FullScreenButton', () => {
  const layout = useLayout()
  const leave = vi.fn()

  beforeEach(() => {
    route.meta = { fullScreen: true }
    layout.setFullScreen(false)
    layout.setFullScreenLeave(leave)
    leave.mockClear()
  })
  afterEach(() => layout.setFullScreenLeave(null))

  it('links to the full-screen view', () => {
    const wrapper = mountButton()
    const link = wrapper.get('a[aria-label="Full screen"]')
    expect(link.attributes('href')).toBe('/network-maps/604?fullscreen=1')
    expect(layout.hasOwnFullScreenExit.value).toBe(false)
  })

  it('draws nothing where the view cannot be full screen', () => {
    route.meta = {}
    expect(mountButton().find('a, button').exists()).toBe(false)
  })

  it('turns into the exit while full screen, in place of the floating one', async () => {
    const wrapper = mountButton()
    layout.setFullScreen(true)
    await wrapper.vm.$nextTick()

    const exit = wrapper.get('button[aria-label="Exit full screen"]')
    expect(wrapper.find('a').exists()).toBe(false)
    expect(layout.hasOwnFullScreenExit.value).toBe(true)
    await exit.trigger('click')
    expect(leave).toHaveBeenCalledOnce()

    layout.setFullScreen(false)
    await wrapper.vm.$nextTick()
    expect(layout.hasOwnFullScreenExit.value).toBe(false)
  })

  it('gives the floating exit back when it goes away', () => {
    layout.setFullScreen(true)
    const wrapper = mountButton()
    expect(layout.hasOwnFullScreenExit.value).toBe(true)
    wrapper.unmount()
    expect(layout.hasOwnFullScreenExit.value).toBe(false)
  })
})
