import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useFullScreen } from '@/composables/useFullScreen'
import { useLayout } from '@/composables/useLayout'

const view = { render: () => null }
let router
let wrapper
let api
let covering = null

async function open(path) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/maps/:mapId?', name: 'maps', component: view, meta: { fullScreen: true } },
    ],
  })
  await router.push(path)
  wrapper = mount(
    {
      setup() {
        api = useFullScreen()
        return () => null
      },
    },
    { global: { plugins: [router] } },
  )
  await flushPromises()
}

async function browserFullScreen(element) {
  covering = element
  document.dispatchEvent(new Event('fullscreenchange'))
  await flushPromises()
}

async function press(key, target = document.body) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  await flushPromises()
}

const { isFullScreen } = useLayout()
const path = () => router.currentRoute.value.fullPath

beforeEach(() => {
  covering = null
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => covering })
  document.exitFullscreen = vi.fn(() => browserFullScreen(null))
})

afterEach(() => {
  wrapper?.unmount()
  document.body.innerHTML = ''
  delete document.fullscreenElement
  delete document.exitFullscreen
})

describe('useFullScreen', () => {
  it('follows the address', async () => {
    await open('/maps/5?fullscreen=1')
    expect(isFullScreen.value).toBe(true)
    await router.push('/maps/5')
    expect(isFullScreen.value).toBe(false)
  })

  it('leaves the address when the browser leaves its full screen', async () => {
    await open('/maps/5?fullscreen=1')
    await browserFullScreen(document.documentElement)
    await browserFullScreen(null)
    expect(path()).toBe('/maps/5')
  })

  it('leaves both from the exit button, and the browser on a step back', async () => {
    await open('/maps/5?fullscreen=1')
    await browserFullScreen(document.documentElement)
    api.leave()
    await flushPromises()
    expect(document.exitFullscreen).toHaveBeenCalledTimes(1)
    expect(path()).toBe('/maps/5')

    await router.push('/maps/5?fullscreen=1')
    await browserFullScreen(document.documentElement)
    await router.push('/maps/5')
    await flushPromises()
    expect(document.exitFullscreen).toHaveBeenCalledTimes(2)
  })

  it('stays when a video in a widget ends its own full screen', async () => {
    await open('/maps/5?fullscreen=1')
    await browserFullScreen(document.body)
    await browserFullScreen(null)
    expect(isFullScreen.value).toBe(true)
  })

  it('leaves on Escape, but not for a dialog or a text field', async () => {
    await open('/maps/5?fullscreen=1')
    document.body.innerHTML = '<div class="p-dialog-mask"></div><input>'
    await press('Escape')
    document.querySelector('.p-dialog-mask').remove()
    await press('Escape', document.querySelector('input'))
    expect(isFullScreen.value).toBe(true)
    await press('Escape')
    expect(path()).toBe('/maps/5')
  })
})
