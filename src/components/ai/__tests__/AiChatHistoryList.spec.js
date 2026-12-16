import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import PrimeVue from 'primevue/config'
import Tooltip from 'primevue/tooltip'
import AiChatHistoryList from '../AiChatHistoryList.vue'

const { routerPush, forgetAiChat, confirmRequire, updateChat, deleteChatAsync } = vi.hoisted(
  () => ({
    routerPush: vi.fn(),
    forgetAiChat: vi.fn(),
    confirmRequire: vi.fn(),
    updateChat: vi.fn(),
    deleteChatAsync: vi.fn(),
  }),
)

vi.mock('vue-router', () => ({ useRouter: () => ({ push: routerPush }) }))
// The router singleton cannot be constructed against the mocked vue-router.
vi.mock('@/router', () => ({
  default: {
    resolve: (to) => ({ href: `/ai/chat?${new URLSearchParams(to.query)}` }),
    push: routerPush,
  },
}))
vi.mock('@/composables/useAiChat', () => ({ forgetAiChat }))
vi.mock('primevue/useconfirm', () => ({ useConfirm: () => ({ require: confirmRequire }) }))
vi.mock('primevue/usetoast', () => ({ useToast: () => ({ add: vi.fn() }) }))

const chats = ref([])
const supported = ref(true)
const error = ref(null)
vi.mock('@/queries/useAiQueries', () => ({
  useAiChats: () => ({
    data: chats,
    isLoading: ref(false),
    error,
    refetch: vi.fn(),
    supported,
  }),
  useUpdateAiChat: () => ({ mutate: updateChat }),
  useDeleteAiChat: () => ({ mutateAsync: deleteChatAsync }),
}))

const EntityContextMenu = {
  name: 'EntityContextMenu',
  props: ['items'],
  methods: { show() {} },
  template: '<div />',
}

function chat(id, overrides = {}) {
  return {
    id,
    title: `Chat ${id}`,
    pinned: false,
    incidentId: null,
    created: '2026-12-14T10:00:00Z',
    lastUpdated: '2026-12-14T10:05:00Z',
    contextUsage: null,
    ...overrides,
  }
}

function mountList(props = {}, tooltip = Tooltip) {
  return mount(AiChatHistoryList, {
    props,
    global: {
      plugins: [PrimeVue],
      directives: { tooltip },
      stubs: { EntityContextMenu, AiChatRenameDialog: true },
    },
  })
}

const titles = (wrapper) => wrapper.findAll('.history-title').map((el) => el.text())

beforeEach(() => {
  chats.value = []
  supported.value = true
  error.value = null
  for (const fn of [routerPush, forgetAiChat, confirmRequire, updateChat, deleteChatAsync]) {
    fn.mockReset()
  }
})

describe('AiChatHistoryList', () => {
  it('puts pinned chats on top and keeps the server order below', () => {
    chats.value = [chat(3), chat(2, { pinned: true }), chat(1)]
    const wrapper = mountList()

    expect(titles(wrapper)).toEqual(['Chat 2', 'Chat 3', 'Chat 1'])
    expect(wrapper.findAll('.history-group-label').map((el) => el.text())).toEqual([
      'Pinned',
      'Recent',
    ])
  })

  it('gives a row one tooltip at a time: the time on its age, not on the whole row', () => {
    const record = (el, { value }) => {
      if (value) el.dataset.tooltip = value
    }
    chats.value = [chat(1)]
    const wrapper = mountList({ links: true }, { mounted: record, updated: record })

    expect(wrapper.find('.history-row-main').attributes('data-tooltip')).toBeUndefined()
    expect(wrapper.find('.history-age').attributes('data-tooltip')).toMatch(/^Last answer /)
  })

  it('shows no group labels without a pinned chat', () => {
    chats.value = [chat(2), chat(1)]

    expect(mountList().find('.history-group-label').exists()).toBe(false)
  })

  it("lists only an incident's chats in its chat", () => {
    chats.value = [chat(3, { incidentId: 42 }), chat(2), chat(1, { incidentId: 7 })]
    const wrapper = mountList({ incidentId: 42 })

    expect(titles(wrapper)).toEqual(['Chat 3'])
  })

  it('filters by title', async () => {
    chats.value = [chat(2, { title: 'Uplink on core-sw-1' }), chat(1, { title: 'Backups' })]
    const wrapper = mountList()

    wrapper
      .findComponent({ name: 'SmartFilterInput' })
      .vm.$emit('update:modelValue', { text: 'UPLINK', tokens: [] })
    await wrapper.vm.$nextTick()

    expect(titles(wrapper)).toEqual(['Uplink on core-sw-1'])
  })

  it('links rows to the chat alone, an incident tag on a chat about one', async () => {
    chats.value = [chat(5, { incidentId: 42 })]
    const wrapper = mountList({ links: true, currentChatId: 5 })
    const link = wrapper.find('a.history-row-main')

    expect(link.attributes('href')).toBe('/ai/chat?chat=5')
    expect(link.attributes('aria-current')).toBe('true')
    expect(wrapper.find('.history-incident').text()).toBe('#42')
    expect(wrapper.find('.history-scope').exists()).toBe(false)
    await link.trigger('click', { button: 0 })
    expect(routerPush).toHaveBeenCalledWith({
      name: 'ai',
      params: { tab: 'chat' },
      query: { chat: '5' },
    })
    expect(wrapper.emitted('open')[0][0].id).toBe(5)
  })

  it("keeps an incident's list on its incident, shown as a chip that lists all chats", () => {
    chats.value = [chat(5, { incidentId: 42 })]
    const wrapper = mountList({
      links: true,
      incidentId: 42,
      allChatsTarget: { name: 'ai', params: { tab: 'chat' }, query: { chat: '5' } },
    })

    expect(wrapper.find('a.history-row-main').attributes('href')).toBe(
      '/ai/chat?incident=42&chat=5',
    )
    expect(wrapper.find('.history-incident').exists()).toBe(false)
    expect(wrapper.find('.history-scope-chip').text()).toBe('Incident #42')
    expect(wrapper.find('a[aria-label="Show all chats"]').attributes('href')).toBe('/ai/chat?chat=5')
  })

  it('opens a chat in place from the drawer', async () => {
    chats.value = [chat(5)]
    const wrapper = mountList()

    await wrapper.find('button.history-row-main').trigger('click')

    expect(wrapper.emitted('open')[0][0].id).toBe(5)
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('offers Open in AI perspective in the drawer only', async () => {
    chats.value = [chat(5)]
    const labels = async (wrapper) => {
      await wrapper.find('.history-row-menu').trigger('click')
      return wrapper.findComponent(EntityContextMenu).props('items').map((item) => item.label)
    }

    expect(await labels(mountList())).toEqual([
      'Open in AI perspective',
      'Rename...',
      'Pin',
      undefined,
      'Delete',
    ])
    expect(await labels(mountList({ links: true }))).toEqual([
      'Rename...',
      'Pin',
      undefined,
      'Delete',
    ])
  })

  it('pins and unpins', async () => {
    chats.value = [chat(5, { pinned: true })]
    const wrapper = mountList()
    await wrapper.find('.history-row-menu').trigger('click')
    const items = wrapper.findComponent(EntityContextMenu).props('items')

    items.find((item) => item.label === 'Unpin').command()

    expect(updateChat.mock.calls[0][0]).toEqual({ chatId: 5, changes: { pinned: false } })
  })

  it('deletes after a confirmation, and drops the chat wherever it is open', async () => {
    chats.value = [chat(5, { title: 'Uplink' })]
    deleteChatAsync.mockResolvedValue(null)
    const wrapper = mountList()
    await wrapper.find('.history-row-menu').trigger('click')
    const items = wrapper.findComponent(EntityContextMenu).props('items')

    items.find((item) => item.label === 'Delete').command()
    const options = confirmRequire.mock.calls[0][0]
    expect(options).toMatchObject({ message: 'Delete chat', subject: 'Uplink' })
    expect(options.details).toEqual(['This cannot be undone.'])

    await options.accept()
    await flushPromises()
    expect(deleteChatAsync).toHaveBeenCalledWith({ chatId: 5 })
    expect(forgetAiChat).toHaveBeenCalledWith(5)
  })

  it('says why the list is empty', () => {
    expect(mountList().find('.history-empty').text()).toBe(
      'No saved chats yet. A chat is saved after its first answer.',
    )
    expect(mountList({ incidentId: 42 }).find('.history-empty').text()).toBe(
      'No saved chats about this incident yet.',
    )
    supported.value = false
    expect(mountList().find('.history-empty').text()).toBe('This server does not keep chats.')
  })
})
