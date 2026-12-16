<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import Dialog from 'primevue/dialog'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import { useToast } from 'primevue/usetoast'
import { useUpdateAiChat } from '@/queries/useAiQueries'

const props = defineProps({
  visible: { type: Boolean, required: true },
  /** @type {import('vue').PropType<import('@/api/aiApi').AiChatSummary|null>} */
  chat: { type: Object, default: null },
})

const emit = defineEmits(['update:visible'])

const toast = useToast()
const { mutateAsync: updateAsync, isPending } = useUpdateAiChat()

const title = ref('')
const input = ref(null)

watch(
  () => props.visible,
  async (open) => {
    if (!open) return
    title.value = props.chat?.title ?? ''
    await nextTick()
    input.value?.$el?.select?.()
  },
)

// The server trims the title too, and refuses a blank one.
const trimmed = computed(() => title.value.trim())
const unchanged = computed(() => trimmed.value === (props.chat?.title ?? ''))

async function onConfirm() {
  if (!props.chat || trimmed.value.length === 0 || unchanged.value) return
  try {
    await updateAsync({ chatId: props.chat.id, changes: { title: trimmed.value } })
    emit('update:visible', false)
  } catch (error) {
    toast.add({ severity: 'error', summary: 'Rename failed', detail: error?.message, life: 3000 })
  }
}
</script>

<template>
  <Dialog
    :visible="visible"
    header="Rename Chat"
    modal
    :style="{ width: '420px' }"
    @update:visible="emit('update:visible', $event)"
  >
    <div class="rename-body">
      <label class="rename-label" for="rename-ai-chat-title">Title</label>
      <InputText
        id="rename-ai-chat-title"
        ref="input"
        v-model="title"
        autofocus
        class="rename-input"
        @keyup.enter="onConfirm"
      />
    </div>

    <template #footer>
      <Button label="Cancel" text severity="secondary" @click="emit('update:visible', false)" />
      <Button
        label="Rename"
        icon="pi pi-pencil"
        :disabled="trimmed.length === 0 || unchanged"
        :loading="isPending"
        @click="onConfirm"
      />
    </template>
  </Dialog>
</template>

<style scoped>
.rename-body {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.rename-label {
  font-size: 0.8125rem;
  color: var(--p-text-muted-color);
}

.rename-input {
  width: 100%;
}
</style>
