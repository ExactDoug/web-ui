<script setup>
/**
 * The caller's saved AI chats, pinned first, then the most recently answered (legacy
 * `AiChatList`). In the AI perspective rows are links to the chat; in the drawer they emit
 * `open` and the chat opens in place.
 */
import { computed, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { useConfirm } from 'primevue/useconfirm'
import { useToast } from 'primevue/usetoast'
import AiChatRenameDialog from '@/components/ai/AiChatRenameDialog.vue'
import AppLink from '@/components/common/AppLink.vue'
import EllipsisText from '@/components/common/EllipsisText.vue'
import EntityContextMenu from '@/components/common/EntityContextMenu.vue'
import QueryErrorState from '@/components/common/QueryErrorState.vue'
import SmartFilterInput from '@/components/common/SmartFilterInput.vue'
import { forgetAiChat } from '@/composables/useAiChat'
import { useAiChats, useDeleteAiChat, useUpdateAiChat } from '@/queries/useAiQueries'
import { openInNewTab, shouldOpenInNewTab } from '@/utils/navigation'
import { aiTarget } from '@/utils/routeTargets'
import { formatAgeCompact, formatDateTime } from '@/utils/timeFormat'

const props = defineProps({
  currentChatId: { type: Number, default: null },
  /** Only the chats bound to this incident, as in legacy's incident chat. */
  incidentId: { type: Number, default: null },
  /** Where the incident chip's remove goes: the same view with every chat listed. */
  allChatsTarget: { type: [Object, String], default: null },
  /** Rows link to the chat in the AI perspective. Without, the menu offers that instead. */
  links: { type: Boolean, default: false },
})

/** `open`: a row was activated in place. `navigate`: the menu went to the AI perspective. */
const emit = defineEmits(['open', 'navigate'])

const router = useRouter()
const confirm = useConfirm()
const toast = useToast()

const { data, isLoading, error, refetch, supported } = useAiChats({ poll: true })
const { mutate: updateChat } = useUpdateAiChat()
const { mutateAsync: deleteChatAsync } = useDeleteAiChat()

// Ages move on between polls.
const now = ref(Date.now())
const clock = setInterval(() => (now.value = Date.now()), 30 * 1000)
onUnmounted(() => clearInterval(clock))

const filterState = ref({ text: '', tokens: [] })

const scoped = computed(() =>
  (data.value ?? []).filter(
    (chat) => props.incidentId == null || chat.incidentId === props.incidentId,
  ),
)

const filtered = computed(() => {
  const text = filterState.value.text.trim().toLowerCase()
  return text ? scoped.value.filter((chat) => chat.title.toLowerCase().includes(text)) : scoped.value
})

// The server sends the newest first; pinned chats go on top, as in legacy.
const groups = computed(() => {
  const pinned = filtered.value.filter((chat) => chat.pinned)
  const recent = filtered.value.filter((chat) => !chat.pinned)
  if (pinned.length === 0) return [{ id: 'recent', label: null, chats: recent }]
  return [
    { id: 'pinned', label: 'Pinned', chats: pinned },
    { id: 'recent', label: 'Recent', chats: recent },
  ].filter((group) => group.chats.length > 0)
})

const emptyMessage = computed(() => {
  if (filterState.value.text.trim()) return `No chats match "${filterState.value.text.trim()}"`
  if (props.incidentId != null) return 'No saved chats about this incident yet.'
  return 'No saved chats yet. A chat is saved after its first answer.'
})

/** The list keeps its incident; a chat bound to one shows that in its own banner. */
function chatTarget(chat) {
  return aiTarget('chat', { chatId: chat.id, incidentId: props.incidentId })
}

function ageTooltip(chat) {
  return chat.lastUpdated ? `Last answer ${formatDateTime(chat.lastUpdated)}` : null
}

const menu = ref(null)
const menuChat = ref(null)

function openMenu(event, chat) {
  menuChat.value = chat
  menu.value.show(event, chat)
}

function openInPerspective(chat, event) {
  const target = chatTarget(chat)
  if (shouldOpenInNewTab(event)) {
    openInNewTab(target)
    return
  }
  router.push(target)
  emit('navigate', chat)
}

const menuItems = computed(() => {
  const chat = menuChat.value
  if (!chat) return []
  return [
    ...(props.links
      ? []
      : [
          {
            label: 'Open in AI perspective',
            icon: 'pi pi-window-maximize',
            command: ({ originalEvent }) => openInPerspective(chat, originalEvent),
          },
        ]),
    { label: 'Rename...', icon: 'pi pi-pencil', command: () => startRename(chat) },
    {
      label: chat.pinned ? 'Unpin' : 'Pin',
      icon: 'pi pi-thumbtack',
      command: () => togglePin(chat),
    },
    { separator: true },
    { label: 'Delete', icon: 'pi pi-trash', command: () => confirmDelete(chat) },
  ]
})

const renameVisible = ref(false)
const renameChat = ref(null)

function startRename(chat) {
  renameChat.value = chat
  renameVisible.value = true
}

function togglePin(chat) {
  updateChat(
    { chatId: chat.id, changes: { pinned: !chat.pinned } },
    {
      onError: (e) =>
        toast.add({ severity: 'error', summary: 'Update failed', detail: e?.message, life: 3000 }),
    },
  )
}

function confirmDelete(chat) {
  confirm.require({
    message: 'Delete chat',
    subject: chat.title,
    details: ['This cannot be undone.'],
    header: 'Confirm Delete',
    icon: 'pi pi-exclamation-triangle',
    rejectLabel: 'Cancel',
    acceptLabel: 'Delete',
    acceptClass: 'p-button-danger',
    accept: async () => {
      try {
        await deleteChatAsync({ chatId: chat.id })
        forgetAiChat(chat.id)
      } catch (e) {
        toast.add({ severity: 'error', summary: 'Delete failed', detail: e?.message, life: 3000 })
      }
    },
  })
}
</script>

<template>
  <div class="ai-chat-history">
    <div class="history-filter">
      <SmartFilterInput v-model="filterState" placeholder="Filter chats..." size="small" />
      <div v-if="incidentId != null" class="history-scope">
        <span class="history-scope-chip">
          Incident #{{ incidentId }}
          <AppLink
            v-if="allChatsTarget"
            v-tooltip.bottom="'Show all chats'"
            :to="allChatsTarget"
            class="history-scope-remove"
            aria-label="Show all chats"
          >
            <i class="pi pi-times" aria-hidden="true" />
          </AppLink>
        </span>
      </div>
    </div>

    <div class="history-list">
      <template v-if="isLoading">
        <div v-for="i in 6" :key="i" class="history-skeleton">
          <Skeleton width="70%" height="0.875rem" />
          <Skeleton width="2rem" height="0.75rem" />
        </div>
      </template>
      <div v-else-if="!supported" class="history-empty">This server does not keep chats.</div>
      <div v-else-if="error" class="history-error">
        <QueryErrorState :error="error" @retry="refetch" />
      </div>
      <template v-else>
        <section v-for="group in groups" :key="group.id" class="history-group">
          <div v-if="group.label" class="history-group-label">{{ group.label }}</div>
          <div
            v-for="chat in group.chats"
            :key="chat.id"
            class="history-row"
            :class="{ active: chat.id === currentChatId }"
          >
            <AppLink
              v-if="links"
              :to="chatTarget(chat)"
              class="history-row-main"
              :aria-current="chat.id === currentChatId ? 'true' : undefined"
              @activate="emit('open', chat)"
              @contextmenu.prevent="openMenu($event, chat)"
            >
              <i v-if="chat.pinned" class="pi pi-thumbtack history-pin" aria-label="Pinned" />
              <EllipsisText class="history-title" :text="chat.title" />
              <span v-if="chat.incidentId && incidentId == null" class="history-incident"
                >#{{ chat.incidentId }}</span
              >
              <span v-tooltip.bottom="ageTooltip(chat)" class="history-age">{{
                formatAgeCompact(chat.lastUpdated, now)
              }}</span>
            </AppLink>
            <button
              v-else
              type="button"
              class="history-row-main"
              :aria-current="chat.id === currentChatId ? 'true' : undefined"
              @click="emit('open', chat)"
              @contextmenu.prevent="openMenu($event, chat)"
            >
              <i v-if="chat.pinned" class="pi pi-thumbtack history-pin" aria-label="Pinned" />
              <EllipsisText class="history-title" :text="chat.title" />
              <span v-if="chat.incidentId && incidentId == null" class="history-incident"
                >#{{ chat.incidentId }}</span
              >
              <span v-tooltip.bottom="ageTooltip(chat)" class="history-age">{{
                formatAgeCompact(chat.lastUpdated, now)
              }}</span>
            </button>
            <Button
              icon="pi pi-ellipsis-v"
              text
              rounded
              severity="secondary"
              size="small"
              class="history-row-menu"
              :aria-label="`Actions for ${chat.title}`"
              @click="openMenu($event, chat)"
            />
          </div>
        </section>
        <div v-if="filtered.length === 0" class="history-empty">{{ emptyMessage }}</div>
      </template>
    </div>

    <EntityContextMenu ref="menu" :items="menuItems" />
    <AiChatRenameDialog v-model:visible="renameVisible" :chat="renameChat" />
  </div>
</template>

<style scoped>
.ai-chat-history {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
}

.history-filter {
  padding: 0.5rem;
  border-bottom: 1px solid var(--p-surface-border);
  flex-shrink: 0;
}

.history-scope {
  display: flex;
  margin-top: 0.5rem;
}

/* As the chips of SmartFilterInput. */
.history-scope-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.125rem 0.25rem 0.125rem 0.5rem;
  background: var(--p-primary-color);
  color: var(--p-primary-contrast-color, #fff);
  border-radius: 0.25rem;
  font-size: 0.75rem;
  font-weight: 500;
  white-space: nowrap;
}

.history-scope-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 0.875rem;
  height: 0.875rem;
  border-radius: 50%;
  opacity: 0.75;
  transition: opacity 0.1s;
}

.history-scope-remove:hover,
.history-scope-remove:focus-visible {
  opacity: 1;
}

.history-scope-remove .pi {
  font-size: 0.5625rem;
}

.history-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0.25rem;
}

.history-group + .history-group {
  margin-top: 0.5rem;
}

.history-group-label {
  padding: 0.375rem 0.625rem 0.25rem;
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--p-text-muted-color);
}

.history-row {
  position: relative;
  display: flex;
  align-items: center;
  border-radius: 0.25rem;
  transition: background-color 0.15s;
}

.history-row:hover {
  background: var(--p-surface-hover);
}

.history-row.active {
  background: var(--p-primary-50);
  color: var(--p-primary-color);
}

.history-row-main {
  /* A <button> in the drawer: undo the chrome a button brings that a row never had. */
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.4rem 0.625rem;
  border: none;
  background: none;
  font: inherit;
  font-size: 0.8125rem;
  color: inherit;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  border-radius: 0.25rem;
}

.history-title {
  flex: 1;
  min-width: 0;
}

.history-pin {
  flex-shrink: 0;
  font-size: 0.75rem;
  color: var(--p-primary-color);
}

.history-incident,
.history-age {
  flex-shrink: 0;
  font-size: 0.6875rem;
  color: var(--p-text-muted-color);
  white-space: nowrap;
}

.history-row.active .history-incident,
.history-row.active .history-age {
  color: var(--p-primary-color);
}

/* The menu button takes the age's place on hover, so a narrow drawer keeps the title wide. */
.history-row-menu {
  position: absolute;
  right: 0.125rem;
  opacity: 0;
  pointer-events: none;
}

.history-row:hover .history-row-menu,
.history-row:focus-within .history-row-menu {
  opacity: 1;
  pointer-events: auto;
}

.history-row:hover .history-age,
.history-row:focus-within .history-age {
  visibility: hidden;
}

.history-skeleton {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.5rem 0.625rem;
  gap: 0.5rem;
}

.history-empty {
  padding: 1.5rem 0.625rem;
  font-size: 0.8125rem;
  color: var(--p-text-muted-color);
  font-style: italic;
  text-align: center;
}

.history-error {
  display: flex;
  justify-content: center;
  padding: 1.5rem 0.625rem;
}
</style>
