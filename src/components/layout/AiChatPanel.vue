<script setup>
import { ref, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import Button from 'primevue/button'
import AiChatTranscript from '@/components/ai/AiChatTranscript.vue'
import AiChatComposer from '@/components/ai/AiChatComposer.vue'
import AiChatHistoryList from '@/components/ai/AiChatHistoryList.vue'
import ObjectIcon from '@/components/objects/ObjectIcon.vue'
import { useLayout } from '@/composables/useLayout'
import { useAiChat } from '@/composables/useAiChat'
import { useNavTarget } from '@/composables/useNavTarget'
import { useResizeHandle } from '@/composables/useResizeHandle'
import { useAiChats } from '@/queries/useAiQueries'
import { useObject } from '@/queries/useObjectQueries'
import { aiTarget, objectIdFromRoute } from '@/utils/routeTargets'

const { isAiChatOpen } = useLayout()
const chat = useAiChat()
const {
  chatId,
  chatIncidentId,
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
  start,
} = chat

const { supported: historySupported } = useAiChats({ enabled: isAiChatOpen })
const { linkBindings } = useNavTarget()

/** The saved chats take the panel's place, with a way back to the conversation. */
const showingHistory = ref(false)
const composerRef = ref(null)

function closePanel() {
  isAiChatOpen.value = false
  showingHistory.value = false
}

function openSavedChat(saved) {
  chat.openChat(saved.id)
  showingHistory.value = false
}

function startNewChat() {
  if (historySupported.value) chat.newChat()
  else chat.clearMessages()
  composerRef.value?.focus()
}

/** The chat in the AI perspective; the panel closes, the conversation goes on there. */
const perspectiveTarget = computed(() =>
  chatId.value != null
    ? aiTarget('chat', { chatId: chatId.value, incidentId: chatIncidentId.value })
    : null,
)

const panelWidth = ref(520)

watch(isAiChatOpen, (open) => {
  if (open) start()
})

// As in legacy, the open object goes with every question. From the route, not the selection
// store, which keeps the last tree object after leaving the object perspectives.
const route = useRoute()
const contextObjectId = computed(() => objectIdFromRoute(route))
const { data: contextObjectData } = useObject(() =>
  isAiChatOpen.value ? contextObjectId.value : null,
)
const contextObject = computed(() =>
  contextObjectData.value?.id === contextObjectId.value ? contextObjectData.value : null,
)
const chatContext = computed(() => {
  const id = contextObjectId.value
  if (id == null) return null
  const name = contextObject.value?.name
  return { type: 'object', object_id: id, ...(name ? { object_name: name } : {}) }
})

function handleSend(text) {
  sendMessage(text, chatContext.value)
}

const { isResizing, handleBindings: resizeBindings } = useResizeHandle({
  size: panelWidth,
  setSize: (px) => (panelWidth.value = px),
  min: 320,
  max: 900,
  label: 'Resize AI assistant panel',
})
</script>

<template>
  <div
    class="ai-chat-panel"
    :class="{ 'is-open': isAiChatOpen, 'is-resizing': isResizing }"
    :style="{ width: `${panelWidth}px` }"
    :inert="!isAiChatOpen"
  >
    <div class="ai-resize-handle" v-bind="resizeBindings" />

    <div v-if="showingHistory" class="ai-panel-header">
      <Button
        label="Chats"
        icon="pi pi-arrow-left"
        text
        severity="secondary"
        size="small"
        aria-label="Back to the chat"
        @click="showingHistory = false"
      />
      <div class="ai-panel-actions">
        <Button
          icon="pi pi-times"
          text
          severity="secondary"
          aria-label="Close"
          v-tooltip.bottom="'Close'"
          @click="closePanel"
        />
      </div>
    </div>
    <div v-else class="ai-panel-header">
      <span class="ai-panel-title">
        <i class="pi pi-sparkles" />
        AI Assistant
      </span>
      <div class="ai-panel-actions">
        <Button
          v-if="historySupported"
          icon="pi pi-history"
          text
          severity="secondary"
          v-tooltip.bottom="'Chat history'"
          aria-label="Chat history"
          @click="showingHistory = true"
        />
        <Button
          v-if="perspectiveTarget && hasConversation"
          as="a"
          icon="pi pi-window-maximize"
          text
          severity="secondary"
          v-tooltip.bottom="'Open in AI perspective'"
          aria-label="Open in AI perspective"
          v-bind="linkBindings(perspectiveTarget, closePanel)"
        />
        <Button
          icon="pi pi-plus"
          text
          severity="secondary"
          v-tooltip.bottom="'New chat'"
          aria-label="New chat"
          :disabled="!hasConversation && !isThinking"
          @click="startNewChat"
        />
        <Button
          icon="pi pi-download"
          text
          severity="secondary"
          v-tooltip.bottom="'Export chat'"
          aria-label="Export chat"
          :disabled="!hasConversation"
          @click="exportChat()"
        />
        <Button
          icon="pi pi-times"
          text
          severity="secondary"
          aria-label="Close"
          v-tooltip.bottom="'Close'"
          @click="closePanel"
        />
      </div>
    </div>

    <AiChatHistoryList
      v-if="showingHistory"
      class="ai-panel-history"
      :current-chat-id="chatId"
      @open="openSavedChat"
      @navigate="closePanel"
    />

    <!-- Hidden, not unmounted, behind the history: the draft and the scroll position stay. -->
    <div v-show="!showingHistory" class="ai-panel-chat">
      <AiChatTranscript
        :messages="messages"
        :is-thinking="isThinking"
        :pending-question="pendingQuestion"
        :current-tool="currentTool"
        :error="error"
        :loading="isLoading"
        @answer="answerQuestion"
      />

      <AiChatComposer
        ref="composerRef"
        :disabled="isThinking || isLoading"
        :context-usage="contextUsage"
        @send="handleSend"
      >
        <template #context>
          <div
            class="ai-context"
            v-tooltip.top="
              chatContext
                ? 'Sent with your messages, so the assistant knows what you are looking at'
                : 'Open an object to ask about it'
            "
          >
            <span class="ai-context-label">Context:</span>
            <template v-if="chatContext">
              <ObjectIcon v-if="contextObject" :object="contextObject" class="ai-context-icon" />
              <span class="ai-context-name">{{
                contextObject?.name ?? `[${chatContext.object_id}]`
              }}</span>
            </template>
            <span v-else class="ai-context-none">None</span>
          </div>
        </template>
      </AiChatComposer>
    </div>
  </div>
</template>

<style scoped>
.ai-chat-panel {
  position: fixed;
  top: 58px;
  right: 0;
  height: calc(-58px + 100vh);
  z-index: 900;
  display: flex;
  flex-direction: column;
  background: var(--p-surface-overlay);
  border-left: 1px solid var(--p-surface-border);
  transform: translateX(100%);
  transition:
    transform 0.25s ease,
    box-shadow 0.25s ease;
  contain: strict;
}

/* Shadow only when open: a closed panel's would reach into the page from the right edge. */
.ai-chat-panel.is-open {
  box-shadow: -4px 0 20px color-mix(in srgb, #000 18%, transparent);
  transform: translateX(0);
}

.ai-chat-panel.is-resizing {
  transition: none;
}

.ai-resize-handle {
  position: absolute;
  left: 0;
  top: 0;
  width: 5px;
  height: 100%;
  cursor: col-resize;
  z-index: 1;
}

/* The handle is a transparent strip, so focus reuses the hover fill; an outline would be
   clipped by the panel edge. */
.ai-resize-handle:hover,
.ai-resize-handle:focus-visible,
.is-resizing .ai-resize-handle {
  background: var(--p-primary-color);
  outline: none;
}

.ai-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.5rem 0.5rem 0.5rem 1rem;
  border-bottom: 1px solid var(--p-surface-border);
  flex-shrink: 0;
}

.ai-panel-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-weight: 600;
  font-size: 1rem;
}

.ai-panel-title .pi {
  color: var(--p-primary-color);
}

.ai-panel-actions {
  display: flex;
  gap: 0.125rem;
}

.ai-panel-chat,
.ai-panel-history {
  flex: 1;
  min-height: 0;
}

.ai-panel-chat {
  display: flex;
  flex-direction: column;
}

/* Context, in the composer toolbar */

.ai-context {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  min-width: 0;
  font-size: 0.8125rem;
  color: var(--p-text-color);
}

.ai-context-label,
.ai-context-none {
  flex-shrink: 0;
  color: var(--p-text-muted-color);
}

.ai-context-icon {
  flex-shrink: 0;
  width: 1rem;
  height: 1rem;
}

.ai-context-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
