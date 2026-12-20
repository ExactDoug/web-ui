import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref, reactive, toValue } from 'vue'
import PrimeVue from 'primevue/config'
import Tooltip from 'primevue/tooltip'
import AiChatPanel from '@/components/layout/AiChatPanel.vue'
import { useLayout } from '@/composables/useLayout'

const sendMessage = vi.fn()

const route = reactive({ name: 'alarms', params: {} })
vi.mock('vue-router', () => ({ useRoute: () => route }))

let requestedObjectId = null
const objectData = ref(null)
vi.mock('@/queries/useObjectQueries', () => ({
  useObject: (id) => {
    requestedObjectId = id
    return { data: objectData }
  },
}))

const chat = {
  chatId: ref(null),
  chatIncidentId: ref(null),
  messages: ref([]),
  isThinking: ref(false),
  isLoading: ref(false),
  pendingQuestion: ref(null),
  currentTool: ref(null),
  contextUsage: ref(null),
  error: ref(null),
  hasConversation: ref(false),
  sendMessage,
  answerQuestion: vi.fn(),
  clearMessages: vi.fn(),
  newChat: vi.fn(),
  openChat: vi.fn(),
  exportChat: vi.fn(),
  start: vi.fn(),
}
vi.mock('@/composables/useAiChat', () => ({ useAiChat: () => chat, forgetAiChat: vi.fn() }))

// The router singleton cannot be constructed against the mocked vue-router.
const { routerPush } = vi.hoisted(() => ({ routerPush: vi.fn() }))
vi.mock('@/router', () => ({
  default: { resolve: () => ({ href: '/ai/chat?chat=5' }), push: routerPush },
}))

const historySupported = ref(true)

const AiChatHistoryList = {
  name: 'AiChatHistoryList',
  props: ['currentChatId', 'links'],
  emits: ['open', 'navigate'],
  template: '<div class="history-stub" />',
}

vi.mock('@/queries/useAiQueries', () => ({
  useSavedPrompts: () => ({ data: ref([]) }),
  useCreateSavedPrompt: () => ({ mutate: vi.fn(), isPending: ref(false) }),
  useAiChats: () => ({ data: ref([]), supported: historySupported }),
}))

vi.mock('primevue/usetoast', () => ({
  useToast: () => ({ add: vi.fn() }),
}))

function mountPanel() {
  return mount(AiChatPanel, {
    global: {
      plugins: [PrimeVue],
      directives: { tooltip: Tooltip },
      stubs: { AiChatHistoryList },
    },
  })
}

beforeEach(() => {
  route.name = 'alarms'
  route.params = {}
  objectData.value = null
  useLayout().isAiChatOpen.value = false
  historySupported.value = true
  chat.chatId.value = null
  chat.chatIncidentId.value = null
  chat.hasConversation.value = false
  chat.newChat.mockClear()
  chat.clearMessages.mockClear()
  chat.openChat.mockClear()
  routerPush.mockClear()
})

describe('AiChatPanel composer', () => {
  it('sends the message and clears the textarea on Enter', async () => {
    sendMessage.mockClear()
    const wrapper = mountPanel()
    const textarea = wrapper.find('textarea')
    await textarea.setValue('hello there')
    await textarea.trigger('keydown', { key: 'Enter' })

    expect(sendMessage).toHaveBeenCalledWith('hello there', null)
    expect(textarea.element.value).toBe('')
  })

  it('inserts a newline instead of sending on Shift+Enter', async () => {
    sendMessage.mockClear()
    const wrapper = mountPanel()
    const textarea = wrapper.find('textarea')
    await textarea.setValue('hello there')
    await textarea.trigger('keydown', { key: 'Enter', shiftKey: true })

    expect(sendMessage).not.toHaveBeenCalled()
    expect(textarea.element.value).toBe('hello there')
  })

  it('shrinks the textarea back down after long text is deleted', async () => {
    // jsdom does no layout, so scrollHeight is stubbed.
    let mockScrollHeight = 0
    Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', {
      configurable: true,
      get: () => mockScrollHeight,
    })

    const wrapper = mountPanel()
    const textarea = wrapper.find('textarea')

    mockScrollHeight = 300
    await textarea.setValue('a very long prompt spanning many lines'.repeat(20))
    expect(textarea.element.style.height).toBe('300px')

    mockScrollHeight = 22
    await textarea.setValue('')
    expect(textarea.element.style.height).toBe('22px')
  })
})

describe('AiChatPanel context', () => {
  async function send(wrapper, text) {
    const textarea = wrapper.find('textarea')
    await textarea.setValue(text)
    await textarea.trigger('keydown', { key: 'Enter' })
  }

  it('sends the object open in the current perspective', async () => {
    sendMessage.mockClear()
    route.name = 'infrastructure'
    route.params = { objectId: '42', viewId: 'overview' }
    objectData.value = { id: 42, class: 'Node', name: 'core-sw-1' }
    const wrapper = mountPanel()

    await send(wrapper, 'why is it down?')

    expect(sendMessage).toHaveBeenCalledWith('why is it down?', {
      type: 'object',
      object_id: 42,
      object_name: 'core-sw-1',
    })
    expect(wrapper.find('.ai-context').text()).toContain('core-sw-1')
  })

  it('sends the id alone while the name is still loading', async () => {
    sendMessage.mockClear()
    route.name = 'network-maps'
    route.params = { mapId: '9' }
    const wrapper = mountPanel()

    await send(wrapper, 'what is on this map?')

    expect(sendMessage).toHaveBeenCalledWith('what is on this map?', {
      type: 'object',
      object_id: 9,
    })
    expect(wrapper.find('.ai-context').text()).toContain('[9]')
  })

  // The selection store keeps the last tree object after the user moves on.
  it('sends no context outside the object perspectives', async () => {
    sendMessage.mockClear()
    route.name = 'alarms'
    route.params = { alarmId: '5' }
    const wrapper = mountPanel()

    await send(wrapper, 'hello')

    expect(sendMessage).toHaveBeenCalledWith('hello', null)
    expect(wrapper.find('.ai-context').text()).toContain('None')
  })

  it('looks the object up only while the panel is open', () => {
    route.name = 'infrastructure'
    route.params = { objectId: '42' }
    mountPanel()

    expect(toValue(requestedObjectId)).toBeNull()
    useLayout().isAiChatOpen.value = true
    expect(toValue(requestedObjectId)).toBe(42)
  })
})

describe('AiChatPanel saved chats', () => {
  const button = (wrapper, label) => wrapper.find(`[aria-label="${label}"]`)

  it('swaps to the saved chats and back, keeping the conversation mounted', async () => {
    const wrapper = mountPanel()

    await button(wrapper, 'Chat history').trigger('click')
    expect(wrapper.findComponent(AiChatHistoryList).exists()).toBe(true)
    expect(wrapper.find('.ai-panel-chat').isVisible()).toBe(false)
    expect(wrapper.find('textarea').exists()).toBe(true)

    await button(wrapper, 'Back to the chat').trigger('click')
    expect(wrapper.findComponent(AiChatHistoryList).exists()).toBe(false)
    expect(wrapper.find('.ai-panel-chat').isVisible()).toBe(true)
  })

  it('opens a picked chat in the panel', async () => {
    const wrapper = mountPanel()
    await button(wrapper, 'Chat history').trigger('click')

    wrapper.findComponent(AiChatHistoryList).vm.$emit('open', { id: 5, title: 'Uplink' })
    await wrapper.vm.$nextTick()

    expect(chat.openChat).toHaveBeenCalledWith(5)
    expect(wrapper.findComponent(AiChatHistoryList).exists()).toBe(false)
  })

  it('closes when a chat goes to the AI perspective', async () => {
    useLayout().isAiChatOpen.value = true
    const wrapper = mountPanel()
    await button(wrapper, 'Chat history').trigger('click')

    wrapper.findComponent(AiChatHistoryList).vm.$emit('navigate', { id: 5 })
    await wrapper.vm.$nextTick()

    expect(useLayout().isAiChatOpen.value).toBe(false)
  })

  it('offers no history on a server that keeps no chats', () => {
    historySupported.value = false
    const wrapper = mountPanel()

    expect(button(wrapper, 'Chat history').exists()).toBe(false)
  })

  it('starts a new chat, or clears on a server that keeps no chats', async () => {
    chat.hasConversation.value = true
    const wrapper = mountPanel()

    await button(wrapper, 'New chat').trigger('click')
    expect(chat.newChat).toHaveBeenCalledTimes(1)

    historySupported.value = false
    await button(wrapper, 'New chat').trigger('click')
    expect(chat.clearMessages).toHaveBeenCalledTimes(1)
    expect(chat.newChat).toHaveBeenCalledTimes(1)
  })

  it('links the open chat to the AI perspective and closes on the way', async () => {
    useLayout().isAiChatOpen.value = true
    const wrapper = mountPanel()
    expect(button(wrapper, 'Open in AI perspective').exists()).toBe(false)

    chat.chatId.value = 5
    chat.hasConversation.value = true
    await wrapper.vm.$nextTick()
    const link = button(wrapper, 'Open in AI perspective')
    expect(link.element.tagName).toBe('A')
    expect(link.attributes('href')).toBe('/ai/chat?chat=5')

    await link.trigger('click', { button: 0 })
    expect(routerPush).toHaveBeenCalledWith({
      name: 'ai',
      params: { tab: 'chat' },
      query: { chat: '5' },
    })
    expect(useLayout().isAiChatOpen.value).toBe(false)
  })
})
