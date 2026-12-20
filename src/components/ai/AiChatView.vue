<script setup>
/**
 * The AI perspective's full-screen chat (legacy `AiAssistantChatView`), with the saved chats
 * beside it. With an incident (legacy "Discuss with AI") the list shows that incident's chats and
 * the first chat is about it. New chat always starts a general chat; the banner of a chat about
 * an incident starts another one about it. The open saved chat is in the URL.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import Button from 'primevue/button'
import AppLink from '@/components/common/AppLink.vue'
import SectionHeader from '@/components/layout/SectionHeader.vue'
import AiChatTranscript from '@/components/ai/AiChatTranscript.vue'
import AiChatComposer from '@/components/ai/AiChatComposer.vue'
import AiChatHistoryList from '@/components/ai/AiChatHistoryList.vue'
import { PERSPECTIVE_CHAT, incidentChatKey, useAiChat } from '@/composables/useAiChat'
import { useWidthSteps } from '@/composables/useWidthSteps'
import { useAiChats } from '@/queries/useAiQueries'
import { useIncident } from '@/queries/useIncidentQueries'
import { prefs } from '@/utils/appStorage'
import { aiTarget, incidentTarget } from '@/utils/routeTargets'

const props = defineProps({
  /** List this incident's chats, and bind the first chat to it. The host keys the component by it. */
  incidentId: { type: Number, default: null },
  /** The saved chat the URL names. */
  chatId: { type: Number, default: null },
})

const HISTORY_OPEN_FIELD = 'aiChatHistoryOpen'

const router = useRouter()

const chat = useAiChat(
  props.incidentId != null ? incidentChatKey(props.incidentId) : PERSPECTIVE_CHAT,
  { incidentId: props.incidentId },
)
const {
  chatId: openChatId,
  chatIncidentId,
  chatTitle,
  isSaved,
  messages,
  isThinking,
  isLoading,
  pendingQuestion,
  currentTool,
  contextUsage,
  error,
  hasConversation,
  sendMessage,
  answerQuestion,
  exportChat,
} = chat

const { data: savedChats, supported: historySupported } = useAiChats()

// The incident the open chat is about: a chat keeps the one it was created with.
const boundIncidentId = computed(() => chatIncidentId.value ?? props.incidentId)
const { data: incident } = useIncident(() => boundIncidentId.value)

/** The list has the current title (generated, renamed); the chat has it as it was opened. */
const savedTitle = computed(() => {
  if (!isSaved.value || openChatId.value == null) return null
  return savedChats.value?.find((c) => c.id === openChatId.value)?.title || chatTitle.value
})

const title = computed(() => {
  const base =
    boundIncidentId.value != null ? `AI Assistant - Incident #${boundIncidentId.value}` : 'AI Assistant'
  return savedTitle.value ? `${base}: ${savedTitle.value}` : base
})

// URL -> chat: a link or back/forward names a saved chat.
watch(
  () => props.chatId,
  (id) => {
    if (id != null && id !== openChatId.value) chat.openChat(id)
  },
  { immediate: true },
)

// Chat -> URL, so a reload or a copied link opens the same chat. A new chat gets its id there
// once it is saved (its first answer); before that the server would not find it. A server that
// keeps no chats could never open the id again.
watch(
  [openChatId, isSaved, historySupported],
  ([id, saved, supported]) => {
    const wanted = supported && id != null && (saved || id === props.chatId) ? id : null
    if (wanted !== props.chatId) {
      router.replace(aiTarget('chat', { incidentId: props.incidentId, chatId: wanted }))
    }
  },
  { immediate: true },
)

// History: beside the chat, open by default as in legacy. Below 48rem of this view it covers
// the chat instead, closed until asked for and again after a pick.
const rootRef = ref(null)
const { isMedium } = useWidthSteps(rootRef)
const historyOpen = ref(prefs.get(HISTORY_OPEN_FIELD, true))
const overlayOpen = ref(false)
const historyShown = computed(
  () => historySupported.value && (isMedium.value ? overlayOpen.value : historyOpen.value),
)

function toggleHistory() {
  if (isMedium.value) {
    overlayOpen.value = !overlayOpen.value
    return
  }
  historyOpen.value = !historyOpen.value
  prefs.set(HISTORY_OPEN_FIELD, historyOpen.value)
}

function handlePicked() {
  overlayOpen.value = false
}

const composerRef = ref(null)

/** A general chat: from an incident's list, in the general one. */
function startNewChat() {
  const general = props.incidentId != null ? useAiChat(PERSPECTIVE_CHAT) : chat
  if (historySupported.value) general.newChat({ incidentId: null })
  else general.clearMessages()
  if (general !== chat) {
    router.push(aiTarget('chat'))
    return
  }
  composerRef.value?.focus()
}

const newChatDisabled = computed(
  () => boundIncidentId.value == null && !hasConversation.value && !isThinking.value,
)

function startIncidentChat() {
  if (historySupported.value) chat.newChat({ incidentId: boundIncidentId.value })
  else chat.clearMessages()
  composerRef.value?.focus()
}

/** All chats, with the open one kept open when it has a question (an empty one is not saved). */
const allChatsTarget = computed(() =>
  aiTarget('chat', { chatId: hasConversation.value ? openChatId.value : null }),
)

onMounted(() => {
  chat.start()
  composerRef.value?.focus()
})
</script>

<template>
  <div ref="rootRef" class="ai-chat-view">
    <SectionHeader :title="title" icon="pi pi-sparkles">
      <template #actions>
        <Button
          v-if="historySupported"
          v-tooltip.bottom="historyShown ? 'Hide chat history' : 'Show chat history'"
          icon="pi pi-history"
          text
          :severity="historyShown ? undefined : 'secondary'"
          size="small"
          aria-label="Chat history"
          :aria-pressed="historyShown"
          @click="toggleHistory"
        />
        <Button
          v-tooltip.bottom="'New chat'"
          icon="pi pi-plus"
          text
          severity="secondary"
          size="small"
          aria-label="New chat"
          :disabled="newChatDisabled"
          @click="startNewChat"
        />
        <Button
          v-tooltip.bottom="'Export chat'"
          icon="pi pi-download"
          text
          severity="secondary"
          size="small"
          aria-label="Export chat"
          :disabled="!hasConversation"
          @click="exportChat(title)"
        />
      </template>
    </SectionHeader>

    <div class="ai-chat-body">
      <aside
        v-if="historyShown"
        class="ai-chat-history-pane"
        :class="{ 'is-overlay': isMedium }"
        aria-label="Chat history"
      >
        <AiChatHistoryList
          links
          :current-chat-id="openChatId"
          :incident-id="incidentId"
          :all-chats-target="allChatsTarget"
          @open="handlePicked"
        />
      </aside>

      <div class="ai-chat-main">
        <!-- What an incident-bound chat is about, and another chat about it. -->
        <div v-if="boundIncidentId != null" class="ai-chat-binding">
          <i class="pi pi-link" />
          <span class="ai-chat-binding-text">
            Discussing
            <AppLink :to="incidentTarget(boundIncidentId)">incident #{{ boundIncidentId }}</AppLink
            ><template v-if="incident?.title">: {{ incident.title }}</template>
          </span>
          <Button
            label="New chat about this incident"
            icon="pi pi-plus"
            text
            size="small"
            class="ai-chat-binding-new"
            :disabled="!hasConversation && !isThinking"
            @click="startIncidentChat"
          />
        </div>

        <AiChatTranscript
          :messages="messages"
          :is-thinking="isThinking"
          :pending-question="pendingQuestion"
          :current-tool="currentTool"
          :error="error"
          :loading="isLoading"
          @answer="answerQuestion"
        />

        <div class="ai-chat-view-composer">
          <AiChatComposer
            ref="composerRef"
            :disabled="isThinking || isLoading"
            :context-usage="contextUsage"
            :placeholder="boundIncidentId != null ? 'Ask about this incident...' : 'Ask something...'"
            @send="sendMessage"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ai-chat-view {
  /* The conversation reads as a column, not a line across a wide screen. */
  --ai-chat-column-width: 52rem;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--p-surface-ground);
}

.ai-chat-body {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
}

.ai-chat-history-pane {
  width: 280px;
  flex-shrink: 0;
  border-right: 1px solid var(--p-surface-border);
  background: var(--p-surface-card);
  min-height: 0;
}

.ai-chat-history-pane.is-overlay {
  position: absolute;
  inset: 0 auto 0 0;
  z-index: 2;
  width: min(20rem, 85%);
  box-shadow: 4px 0 16px color-mix(in srgb, #000 15%, transparent);
}

.ai-chat-main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.ai-chat-binding {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  border-bottom: 1px solid var(--p-surface-border);
  background: color-mix(in srgb, var(--p-primary-color) 6%, var(--p-surface-card));
  font-size: 0.8125rem;
  flex-shrink: 0;
}

.ai-chat-binding .pi {
  color: var(--p-primary-color);
  flex-shrink: 0;
}

.ai-chat-binding-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-chat-binding-new {
  flex-shrink: 0;
  margin: -0.25rem 0;
}

.ai-chat-view-composer {
  width: 100%;
  max-width: calc(var(--ai-chat-column-width) + 2rem);
  margin: 0 auto;
}
</style>
