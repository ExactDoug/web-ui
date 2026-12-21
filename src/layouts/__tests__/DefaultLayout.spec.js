import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { reactive, ref } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const route = reactive({
  name: 'infrastructure',
  path: '/objects/1',
  params: {},
  query: {},
  meta: {},
})
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({}) }))
// The shell around the sidebar; their own imports reach the router.
const empty = { default: { render: () => null } }
vi.mock('@/components/layout/AppHeader.vue', () => empty)
vi.mock('@/components/layout/AppNavigation.vue', () => empty)
vi.mock('@/components/layout/RegionFocusHint.vue', () => empty)
vi.mock('@/components/objects/ObjectIconPreviewBar.vue', () => empty)
vi.mock('@/components/search/GlobalSearch.vue', () => empty)
vi.mock('@/composables/useAlarmFeed', () => ({ useAlarmFeed: () => {} }))
vi.mock('@/composables/useObjectStatusSync', () => ({ useObjectStatusSync: () => {} }))
vi.mock('@/composables/useObjectChangeStream', () => ({
  useObjectChangeStream: () => ({ isOpen: ref(false) }),
}))
vi.mock('@/composables/useFilterShortcut', () => ({ useFilterShortcut: () => {} }))
vi.mock('@/modules', () => ({ useModuleRuntime: () => {} }))
vi.mock('@/composables/useRegionFocus', async (importOriginal) => ({
  ...(await importOriginal()),
  useRegionFocus: () => ({ activeRegion: ref(null) }),
}))

// A window too narrow to dock the sidebar; `changeMedia` moves it across.
const mediaListeners = []
let narrow = true
globalThis.matchMedia = () => ({
  get matches() {
    return narrow
  },
  addEventListener: (_type, listener) => mediaListeners.push(listener),
})
const changeMedia = (matches) => {
  narrow = matches
  mediaListeners.forEach((listener) => listener({ matches }))
}

const { default: DefaultLayout } = await import('@/layouts/DefaultLayout.vue')
const { useLayout } = await import('@/composables/useLayout')

let wrapper

function mountLayout() {
  wrapper = mount(DefaultLayout, {
    attachTo: document.body,
    global: {
      directives: { tooltip: {} },
      stubs: {
        ErrorBoundary: { template: '<div><slot /></div>' },
        RouterView: { template: '<button id="view-btn">view</button>' },
      },
    },
  })
}

const layoutEl = () => wrapper.find('.default-layout')
const sidebar = () => wrapper.find('aside.app-sidebar')
const strip = () => wrapper.find('.layout-sidebar-reopen')
const backdrop = () => wrapper.find('.layout-sidebar-backdrop')
const isShown = (w) => w.exists() && w.element.style.display !== 'none'

async function openDrawer() {
  await strip().trigger('click')
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  route.path = '/objects/1'
  route.meta = { sidebar: true }
  changeMedia(true)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  useLayout().hideSidebar()
})

describe('DefaultLayout sidebar in a narrow window', () => {
  it('starts closed, with the strip that opens it', () => {
    mountLayout()

    expect(layoutEl().classes()).toContain('sidebar-overlay')
    expect(isShown(sidebar())).toBe(false)
    expect(strip().attributes('aria-expanded')).toBe('false')
  })

  it('opens over the view and takes the keyboard', async () => {
    mountLayout()

    await openDrawer()

    expect(layoutEl().classes()).toContain('sidebar-drawer-open')
    expect(isShown(sidebar())).toBe(true)
    expect(backdrop().exists()).toBe(true)
    expect(strip().attributes('aria-expanded')).toBe('true')
    expect(sidebar().element.contains(document.activeElement)).toBe(true)
  })

  it('closes when something picked in it navigates, and hands the keyboard to the view', async () => {
    mountLayout()
    await openDrawer()

    route.path = '/objects/2'
    await flushPromises()

    expect(isShown(sidebar())).toBe(false)
    expect(document.activeElement).toBe(wrapper.find('main').element)
  })

  it('stays open while the path does not change', async () => {
    mountLayout()
    await openDrawer()

    route.meta = { sidebar: true, title: 'Infrastructure' }
    await flushPromises()

    expect(isShown(sidebar())).toBe(true)
  })

  it('closes on Escape and returns the keyboard to the strip', async () => {
    mountLayout()
    await openDrawer()

    await sidebar().trigger('keydown', { key: 'Escape' })

    expect(isShown(sidebar())).toBe(false)
    expect(document.activeElement).toBe(strip().element)
  })

  it('leaves an Escape that a filter already used', async () => {
    mountLayout()
    await openDrawer()

    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    event.preventDefault()
    sidebar().element.dispatchEvent(event)
    await flushPromises()

    expect(isShown(sidebar())).toBe(true)
  })

  it('closes on a click beside it', async () => {
    mountLayout()
    await openDrawer()

    await backdrop().trigger('click')

    expect(isShown(sidebar())).toBe(false)
    expect(backdrop().exists()).toBe(false)
  })

  it('docks again when the window grows wide enough', async () => {
    mountLayout()
    await openDrawer()

    changeMedia(false)
    await flushPromises()

    expect(layoutEl().classes()).not.toContain('sidebar-overlay')
    expect(isShown(sidebar())).toBe(true)
    expect(backdrop().exists()).toBe(false)
    expect(strip().exists()).toBe(false)
  })
})
