import { ref, computed, shallowRef } from 'vue'
import {
  createAiChat,
  sendAiMessage,
  getAiChatStatus,
  answerAiChatQuestion,
  clearAiChat,
  getAiChat,
} from '@/api/aiApi'
import { queryClient } from '@/queries/config'
import { aiKeys } from '@/queries/useAiQueries'
import { chatToMarkdown } from '@/utils/aiChatDisplay'
import { downloadText } from '@/utils/fileDownload'

const POLL_INTERVAL_MS = 1500

/** The server titles a chat from its first prompt, then replaces that with a generated title. */
const GENERATED_TITLE_DELAY_MS = 10 * 1000

let msgIdCounter = 0

// The server answers 503 (`RCC_AI_ASSISTANT_NOT_AVAILABLE`) when no AI provider is configured,
// e.g. after a restart without one while this app stayed open.
const NOT_CONFIGURED_MESSAGE =
  'The AI assistant is not configured on this server. An administrator has to configure an ' +
  'AI provider in the server configuration and restart the server.'

const CHAT_GONE_MESSAGE = 'This chat no longer exists.'

/** @param {unknown} e @param {string} fallback */
function chatErrorMessage(e, fallback) {
  if (e?.status === 503) return NOT_CONFIGURED_MESSAGE
  return e?.message || fallback
}

const WELCOME_MESSAGE =
  "Hello! I'm your AI assistant. I can help you with setting up your monitoring " +
  'environment, day-to-day operations, and analyzing problems. Feel free to ask any questions!'

function welcomeMessage() {
  return { id: ++msgIdCounter, role: 'assistant', content: WELCOME_MESSAGE, timestamp: new Date() }
}

/** @param {{ role: string, text: string, timestamp?: string }} message - from `getAiChat` */
function savedMessage(message) {
  return {
    id: ++msgIdCounter,
    role: message.role === 'user' ? 'user' : 'assistant',
    content: message.text ?? '',
    timestamp: message.timestamp ? new Date(message.timestamp) : new Date(),
  }
}

function invalidateChatList() {
  queryClient.invalidateQueries({ queryKey: aiKeys.chats() })
}

/**
 * Live conversations by server chat id. Two places showing one chat share its conversation:
 * the status route hands a finished answer out once, so two pollers would split it.
 *
 * @type {Map<number, ReturnType<typeof createConversation>>}
 */
const conversations = new Map()

/** @type {Map<string, ReturnType<typeof createSlot>>} */
const slots = new Map()

/**
 * One server chat with its transcript and poll loop.
 *
 * @param {{ incidentId?: number|null, chatId?: number|null }} [options] - `incidentId` binds a
 *   new chat to an incident at creation; it cannot be changed later.
 */
function createConversation({ incidentId = null, chatId = null } = {}) {
  const id = ref(chatId)
  const boundIncidentId = ref(incidentId)
  const title = ref(null)
  const messages = ref([])
  const isThinking = ref(false)
  /** Reading a saved chat. */
  const isLoading = ref(false)
  const error = ref(null)

  /** The question the assistant is blocked on; status stays `processing` until answered. */
  const pendingQuestion = ref(null)

  const currentTool = ref(null)

  /** `{ tokens, window }` after the last LLM call. */
  const contextUsage = ref(null)

  /** In the saved list: opened from it, or answered at least once. */
  const isSaved = ref(chatId != null)

  const hasConversation = computed(() => messages.value.some((m) => m.role === 'user'))

  let pollingTimer = null

  // The server keeps a sent context in effect for following requests, so it is only sent when
  // it changes; repeating it would fill the model's context window with copies.
  let lastSentContext = null

  /** Shared, so opening the chat and sending at once create one chat, not two. */
  let creating = null
  /** A creation or read that resolves after this is gone (sign-out, switched away) is dropped. */
  let disposed = false

  function setId(newId) {
    if (id.value != null && conversations.get(id.value) === conversation) {
      conversations.delete(id.value)
    }
    id.value = newId
    if (newId != null) conversations.set(newId, conversation)
  }

  function ensureSession() {
    if (id.value != null) return Promise.resolve()
    if (creating) return creating
    const body = boundIncidentId.value != null ? { incidentId: boundIncidentId.value } : {}
    const request = createAiChat(body)
      .then((result) => {
        if (disposed) return
        setId(result.chatId)
        lastSentContext = null
        if (messages.value.length === 0) messages.value = [welcomeMessage()]
      })
      .finally(() => {
        if (creating === request) creating = null
      })
    creating = request
    return request
  }

  /** Creates the server-side chat when shown, so a refusal shows before the first question. */
  async function start() {
    try {
      await ensureSession()
    } catch (e) {
      error.value = chatErrorMessage(e, 'Failed to start chat session')
    }
  }

  function applySaved(chat) {
    messages.value = chat.messages.map(savedMessage)
    contextUsage.value = chat.contextUsage
    boundIncidentId.value = chat.incidentId
    title.value = chat.title
    isSaved.value = true
  }

  /** Reads a saved chat into this conversation; throws what the server answered (404: gone). */
  async function load() {
    isLoading.value = true
    try {
      const chat = await getAiChat(id.value)
      if (disposed) return
      applySaved(chat)
      // As in legacy, an opened chat gets the current context with its next question.
      lastSentContext = null
    } finally {
      isLoading.value = false
    }
  }

  function stopPolling() {
    if (pollingTimer != null) {
      clearTimeout(pollingTimer)
      pollingTimer = null
    }
  }

  function finishRun() {
    isThinking.value = false
    pendingQuestion.value = null
    currentTool.value = null
  }

  function answered() {
    const first = !isSaved.value
    isSaved.value = true
    invalidateChatList()
    if (first) setTimeout(invalidateChatList, GENERATED_TITLE_DELAY_MS)
  }

  async function poll() {
    pollingTimer = null
    try {
      const status = await getAiChatStatus(id.value)
      if (disposed) return
      contextUsage.value = status.contextUsage ?? null
      if (status.status === 'completed' && status.response != null) {
        messages.value = [
          ...messages.value,
          {
            id: ++msgIdCounter,
            role: 'assistant',
            content: status.response,
            timestamp: new Date(),
          },
        ]
        error.value = null
        finishRun()
        answered()
        releaseIfUnused(conversation)
        return
      }
      if (status.status === 'completed' || status.status === 'idle') {
        // Another reader of this chat (a second browser tab) took the answer; the saved chat
        // has it.
        finishRun()
        try {
          applySaved(await getAiChat(id.value))
        } catch (e) {
          error.value = e.message || 'Failed to read the answer'
        }
        answered()
        releaseIfUnused(conversation)
        return
      }
      if (status.status === 'error') {
        error.value = status.errorMessage || 'An error occurred'
        finishRun()
        releaseIfUnused(conversation)
        return
      }

      pendingQuestion.value = status.pendingQuestion ?? null
      // Servers before netxms 2a49dc61c1 call it `currentFunction`.
      currentTool.value = status.currentTool ?? status.currentFunction ?? null
      pollingTimer = setTimeout(poll, POLL_INTERVAL_MS)
    } catch (e) {
      if (disposed) return
      error.value = e.message || 'Failed to get response'
      finishRun()
      releaseIfUnused(conversation)
    }
  }

  /**
   * Clears the question optimistically: if the server disagrees the next poll puts it back.
   *
   * @param {{ positive?: boolean, selectedOption?: number }} answer
   */
  async function answerQuestion({ positive = false, selectedOption = -1 } = {}) {
    const question = pendingQuestion.value
    if (question == null) return

    pendingQuestion.value = null
    try {
      await answerAiChatQuestion(id.value, {
        questionId: question.id,
        positive,
        selectedOption,
      })
    } catch (e) {
      error.value = e.message || 'Failed to send answer'
      pendingQuestion.value = question
    }
  }

  /**
   * @param {string} text
   * @param {object|null} [context] - e.g. `{ type: 'object', object_id, object_name }`
   */
  async function sendMessage(text, context = null) {
    if (!text.trim() || isThinking.value || isLoading.value) return
    error.value = null

    try {
      await ensureSession()
    } catch (e) {
      error.value = chatErrorMessage(e, 'Failed to start chat session')
      return
    }

    messages.value = [
      ...messages.value,
      { id: ++msgIdCounter, role: 'user', content: text, timestamp: new Date() },
    ]
    isThinking.value = true

    const contextJson = context ? JSON.stringify(context) : null
    let contextSent = contextJson != null && contextJson !== lastSentContext

    try {
      try {
        await sendAiMessage(id.value, text, contextSent ? context : undefined)
      } catch (e) {
        if (e?.status !== 404) throw e
        // The server no longer has the chat (deleted elsewhere, or never saved and idle for a
        // day). As in legacy, the question goes to a new chat, with the context.
        setId(null)
        isSaved.value = false
        await ensureSession()
        contextSent = contextJson != null
        await sendAiMessage(id.value, text, context ?? undefined)
      }
    } catch (e) {
      error.value = chatErrorMessage(e, 'Failed to send message')
      isThinking.value = false
      return
    }
    if (contextSent) lastSentContext = contextJson

    stopPolling()
    pollingTimer = setTimeout(poll, POLL_INTERVAL_MS)
  }

  /** For servers without saved chats; on one with them, clearing drops the saved chat too. */
  async function clear() {
    stopPolling()
    finishRun()
    error.value = null
    contextUsage.value = null
    // The server forgets context messages too.
    lastSentContext = null
    isSaved.value = false
    if (id.value != null) {
      try {
        await clearAiChat(id.value)
      } catch {
        // Local state is reset regardless.
      }
      messages.value = [welcomeMessage()]
    } else {
      messages.value = []
    }
  }

  /** @param {string} [exportTitle] */
  function exportChat(exportTitle) {
    const date = new Date().toISOString().slice(0, 10)
    downloadText(
      `ai-chat-${date}.md`,
      chatToMarkdown(messages.value, { title: exportTitle }),
      'text/markdown;charset=utf-8;',
    )
  }

  function dispose() {
    disposed = true
    stopPolling()
    if (id.value != null && conversations.get(id.value) === conversation) {
      conversations.delete(id.value)
    }
  }

  const conversation = {
    id,
    incidentId: boundIncidentId,
    title,
    messages,
    isThinking,
    isLoading,
    pendingQuestion,
    currentTool,
    contextUsage,
    error,
    isSaved,
    hasConversation,
    ensureSession,
    start,
    load,
    sendMessage,
    answerQuestion,
    clear,
    exportChat,
    stopPolling,
    dispose,
  }
  return conversation
}

/**
 * A conversation nothing shows is dropped, unless a question is still running: it keeps
 * polling so the answer is taken here, and is dropped when the run ends.
 */
function releaseIfUnused(conversation) {
  if (conversation.isThinking.value) return
  for (const slot of slots.values()) {
    if (slot.conversation.value === conversation) return
  }
  conversation.dispose()
}

/**
 * A place that shows a chat (the drawer, the perspective, an incident's chat) and can switch it.
 *
 * @param {{ incidentId?: number|null }} [options] - new chats here are bound to this incident
 */
function createSlot({ incidentId = null } = {}) {
  const conversation = shallowRef(createConversation({ incidentId }))

  function show(next) {
    const previous = conversation.value
    if (previous === next) return
    conversation.value = next
    releaseIfUnused(previous)
  }

  function startFresh(errorMessage = null, boundTo = incidentId) {
    const fresh = createConversation({ incidentId: boundTo })
    show(fresh)
    fresh.start()
    if (errorMessage) fresh.error.value = errorMessage
  }

  /** Shows the saved chat `chatId`, read from the server unless it is live already. */
  async function openChat(chatId) {
    if (conversation.value.id.value === chatId) return
    const live = conversations.get(chatId)
    if (live) {
      show(live)
      return
    }
    const next = createConversation({ chatId })
    conversations.set(chatId, next)
    show(next)
    try {
      await next.load()
    } catch (e) {
      if (conversation.value !== next) return
      startFresh(e?.status === 404 ? CHAT_GONE_MESSAGE : e?.message || 'Failed to open the chat')
    }
  }

  /**
   * The open chat stays in the saved list; an empty one about the same incident is kept.
   *
   * @param {{ incidentId?: number|null }} [options] - the new chat's incident; this slot's by default
   */
  function newChat({ incidentId: boundTo = incidentId } = {}) {
    const current = conversation.value
    const empty = !current.hasConversation.value && !current.isThinking.value
    if (empty && current.incidentId.value === boundTo) {
      current.error.value = null
      return
    }
    startFresh(null, boundTo)
  }

  /** Sign-out: a fresh conversation, not started. */
  function reset() {
    conversation.value.dispose()
    conversation.value = createConversation({ incidentId })
  }

  const field = (name) => computed(() => conversation.value[name].value)

  return {
    conversation,
    /** New chats here are bound to it. */
    incidentId,
    chatId: field('id'),
    /** The incident the open chat is bound to. */
    chatIncidentId: field('incidentId'),
    /** As read when the chat was opened; the saved list has the current one. */
    chatTitle: field('title'),
    messages: field('messages'),
    isThinking: field('isThinking'),
    isLoading: field('isLoading'),
    pendingQuestion: field('pendingQuestion'),
    currentTool: field('currentTool'),
    contextUsage: field('contextUsage'),
    error: field('error'),
    isSaved: field('isSaved'),
    hasConversation: field('hasConversation'),
    ensureSession: () => conversation.value.ensureSession(),
    start: () => conversation.value.start(),
    sendMessage: (text, context) => conversation.value.sendMessage(text, context),
    answerQuestion: (answer) => conversation.value.answerQuestion(answer),
    clearMessages: () => conversation.value.clear(),
    exportChat: (exportTitle) => conversation.value.exportChat(exportTitle),
    stopPolling: () => conversation.value.stopPolling(),
    openChat,
    newChat,
    /**
     * @param {string|null} [errorMessage] - shown in the new chat
     * @param {number|null} [boundTo] - the new chat's incident; this slot's by default
     */
    startFresh,
    reset,
  }
}

export const PANEL_CHAT = 'panel'
export const PERSPECTIVE_CHAT = 'perspective'

export function incidentChatKey(incidentId) {
  return `incident:${incidentId}`
}

/**
 * Module state, so a chat outlives the component showing it. Each key shows one chat at a time
 * and can switch to another.
 *
 * @param {string} [key]
 * @param {{ incidentId?: number|null }} [options] - used only when the key is first seen
 */
export function useAiChat(key = PANEL_CHAT, options) {
  let slot = slots.get(key)
  if (!slot) {
    slot = createSlot(options)
    slots.set(key, slot)
  }
  return slot
}

/** After a delete: every place showing the chat starts a new one, as legacy does. */
export function forgetAiChat(chatId) {
  for (const slot of slots.values()) {
    if (slot.chatId.value === chatId) slot.startFresh()
  }
  conversations.get(chatId)?.dispose()
}

/**
 * For sign-out. Slots are reset in place, not removed: components hold on to their instance.
 * Local only: the chats stay saved on the server for the account.
 */
export function resetChat() {
  for (const conversation of conversations.values()) conversation.dispose()
  conversations.clear()
  for (const slot of slots.values()) slot.reset()
}
