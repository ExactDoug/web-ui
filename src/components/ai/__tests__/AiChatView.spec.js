import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, enableAutoUnmount } from '@vue/test-utils'
import { ref } from 'vue'
import PrimeVue from 'primevue/config'
import Tooltip from 'primevue/tooltip'
import AiChatView from '../AiChatView.vue'

const { routerReplace, routerPush } = vi.hoisted(() => ({
  routerReplace: vi.fn(),
  routerPush: vi.fn(),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: routerReplace, push: routerPush }) }))
// The router singleton cannot be constructed against the mocked vue-router.
vi.mock('@/router', () => ({ default: { resolve: () => ({ href: '/' }), push: vi.fn() } }))

const chat = {
  chatId: ref(null),
  chatIncidentId: ref(null),
  chatTitle: ref(null),
  isSaved: ref(false),
  messages: ref([]),
  isThinking: ref(false),
  isLoading: ref(false),
  pendingQuestion: ref(null),
  currentTool: ref(null),
  contextUsage: ref(null),
  error: ref(null),
  hasConversation: ref(false),
  sendMessage: vi.fn(),
  answerQuestion: vi.fn(),
  exportChat: vi.fn(),
  start: vi.fn(),
  openChat: vi.fn(),
  newChat: vi.fn(),
  clearMessages: vi.fn(),
}
const usedKeys = []
/** Slots other than the one under test, by key. */
const otherSlots = new Map()
vi.mock('@/composables/useAiChat', () => ({
  PERSPECTIVE_CHAT: 'perspective',
  incidentChatKey: (id) => `incident:${id}`,
  useAiChat: (key) => {
    usedKeys.push(key)
    return otherSlots.get(key) ?? chat
  },
}))

const savedChats = ref([])
const historySupported = ref(true)
vi.mock('@/queries/useAiQueries', () => ({
  useAiChats: () => ({ data: savedChats, supported: historySupported }),
}))
vi.mock('@/queries/useIncidentQueries', () => ({ useIncident: () => ({ data: ref(null) }) }))

const isMedium = ref(false)
vi.mock('@/composables/useWidthSteps', () => ({ useWidthSteps: () => ({ isMedium }) }))

const AiChatHistoryList = {
  name: 'AiChatHistoryList',
  props: { currentChatId: Number, incidentId: Number, links: Boolean, allChatsTarget: Object },
  emits: ['open'],
  template: '<div class="history-stub" />',
}

function mountView(props = {}) {
  return mount(AiChatView, {
    props,
    global: {
      plugins: [PrimeVue],
      directives: { tooltip: Tooltip },
      stubs: {
        AiChatHistoryList,
        AiChatTranscript: true,
        AiChatComposer: { methods: { focus() {} }, template: '<div />' },
      },
    },
  })
}

// The chat state is shared, so a view left mounted would answer the next test's changes.
enableAutoUnmount(afterEach)

const button = (wrapper, label) => wrapper.find(`[aria-label="${label}"]`)
const history = (wrapper) => wrapper.findComponent(AiChatHistoryList)

beforeEach(() => {
  localStorage.clear()
  routerReplace.mockClear()
  routerPush.mockClear()
  usedKeys.length = 0
  otherSlots.clear()
  chat.chatId.value = null
  chat.chatIncidentId.value = null
  chat.chatTitle.value = null
  chat.isSaved.value = false
  chat.hasConversation.value = false
  chat.openChat.mockReset()
  chat.newChat.mockClear()
  chat.clearMessages.mockClear()
  savedChats.value = []
  historySupported.value = true
  isMedium.value = false
})

describe('AiChatView and the URL', () => {
  it('opens the saved chat the URL names', () => {
    mountView({ chatId: 5 })

    expect(chat.openChat).toHaveBeenCalledWith(5)
  })

  it('puts a saved chat into the URL, with its incident', () => {
    chat.chatId.value = 7
    chat.isSaved.value = true
    mountView({ incidentId: 42 })

    expect(usedKeys).toEqual(['incident:42'])
    expect(routerReplace).toHaveBeenCalledWith({
      name: 'ai',
      params: { tab: 'chat' },
      query: { incident: '42', chat: '7' },
    })
  })

  it('leaves a new chat out of the URL until its first answer saves it', async () => {
    chat.chatId.value = 8
    mountView()
    expect(routerReplace).not.toHaveBeenCalled()

    chat.isSaved.value = true
    await Promise.resolve()

    expect(routerReplace).toHaveBeenCalledWith({
      name: 'ai',
      params: { tab: 'chat' },
      query: { chat: '8' },
    })
  })

  it('drops the chat from the URL when a new one starts', async () => {
    chat.chatId.value = 5
    chat.isSaved.value = true
    mountView({ chatId: 5 })
    expect(routerReplace).not.toHaveBeenCalled()

    chat.chatId.value = null
    chat.isSaved.value = false
    await Promise.resolve()

    expect(routerReplace).toHaveBeenCalledWith({ name: 'ai', params: { tab: 'chat' } })
  })

  it('keeps the URL free of chat ids on a server that keeps no chats', async () => {
    historySupported.value = false
    chat.chatId.value = 9
    mountView()

    chat.isSaved.value = true
    await Promise.resolve()

    expect(routerReplace).not.toHaveBeenCalled()
  })
})

describe('AiChatView history', () => {
  it('shows the saved chats beside the chat by default, as links', () => {
    chat.chatId.value = 3
    const wrapper = mountView({ incidentId: 42 })

    expect(history(wrapper).props()).toMatchObject({
      links: true,
      currentChatId: 3,
      incidentId: 42,
    })
  })

  it('remembers that the list was hidden', async () => {
    const wrapper = mountView()

    await button(wrapper, 'Chat history').trigger('click')
    expect(history(wrapper).exists()).toBe(false)

    expect(history(mountView()).exists()).toBe(false)
  })

  it('covers the chat when narrow, only when asked, and closes after a pick', async () => {
    isMedium.value = true
    const wrapper = mountView()
    expect(history(wrapper).exists()).toBe(false)

    await button(wrapper, 'Chat history').trigger('click')
    expect(wrapper.find('.ai-chat-history-pane').classes()).toContain('is-overlay')

    history(wrapper).vm.$emit('open', { id: 4 })
    await wrapper.vm.$nextTick()
    expect(history(wrapper).exists()).toBe(false)
  })

  it('offers no history on a server that keeps no chats', () => {
    historySupported.value = false
    const wrapper = mountView()

    expect(history(wrapper).exists()).toBe(false)
    expect(button(wrapper, 'Chat history').exists()).toBe(false)
  })

  it('titles the view with the saved title from the list', () => {
    chat.chatId.value = 7
    chat.isSaved.value = true
    chat.chatTitle.value = 'Why is core-sw-1 down?'
    savedChats.value = [{ id: 7, title: 'Core switch uplink failure' }]

    const wrapper = mountView({ chatId: 7 })

    expect(wrapper.find('.section-header').text()).toContain(
      'AI Assistant: Core switch uplink failure',
    )
  })

  it('starts a new chat, or clears on a server that keeps no chats', async () => {
    chat.hasConversation.value = true
    const wrapper = mountView()

    await button(wrapper, 'New chat').trigger('click')
    expect(chat.newChat).toHaveBeenCalledWith({ incidentId: null })
    expect(routerPush).not.toHaveBeenCalled()

    historySupported.value = false
    await wrapper.vm.$nextTick()
    await button(wrapper, 'New chat').trigger('click')
    expect(chat.clearMessages).toHaveBeenCalledTimes(1)
  })

  it('leaves an incident\'s list for a new general chat on New chat', async () => {
    const general = { newChat: vi.fn(), clearMessages: vi.fn() }
    const wrapper = mountView({ incidentId: 42 })
    otherSlots.set('perspective', general)

    await button(wrapper, 'New chat').trigger('click')

    expect(general.newChat).toHaveBeenCalledWith({ incidentId: null })
    expect(chat.newChat).not.toHaveBeenCalled()
    expect(routerPush).toHaveBeenCalledWith({ name: 'ai', params: { tab: 'chat' } })
  })

  it('offers New chat in an empty chat about an incident', () => {
    chat.chatIncidentId.value = 5

    expect(button(mountView(), 'New chat').attributes('disabled')).toBeUndefined()
  })

  it('starts another chat about the incident from its banner', async () => {
    chat.chatIncidentId.value = 5
    chat.hasConversation.value = true
    const wrapper = mountView()
    const banner = wrapper.find('.ai-chat-binding')

    expect(banner.text()).not.toContain('General chat')
    await banner.find('button').trigger('click')

    expect(banner.find('button').text()).toBe('New chat about this incident')
    expect(chat.newChat).toHaveBeenCalledWith({ incidentId: 5 })
  })

  it('lists all chats from an incident\'s list with the open chat kept, once it has a question', async () => {
    chat.chatId.value = 7
    const wrapper = mountView({ incidentId: 42 })
    expect(history(wrapper).props('allChatsTarget')).toEqual({ name: 'ai', params: { tab: 'chat' } })

    chat.hasConversation.value = true
    await wrapper.vm.$nextTick()
    expect(history(wrapper).props('allChatsTarget')).toEqual({
      name: 'ai',
      params: { tab: 'chat' },
      query: { chat: '7' },
    })
  })
})
