import { computed } from 'vue'
import { useQuery, useMutation, useQueryClient } from '@tanstack/vue-query'
import * as aiApi from '@/api/aiApi'
import { MODERATE_TIER, VOLATILE_TIER } from './config'

export const aiKeys = {
  all: () => ['ai'],
  skillsAndTools: () => ['ai', 'skills-and-tools'],
  savedPrompts: () => ['ai', 'saved-prompts'],
  memory: () => ['ai', 'memory'],
  messages: () => ['ai', 'messages'],
  chats: () => ['ai', 'chats'],
}

/** Servers before netxms 9f6c1bff89 have only `POST /v1/ai/chat`. */
const NO_CHAT_HISTORY_STATUS = 405

/**
 * The caller's saved chats. The WebAPI does not notify chat changes, and a generated title
 * replaces the first one seconds after the first answer, so a shown list polls.
 *
 * @param {{ enabled?: import('vue').MaybeRefOrGetter<boolean>, poll?: boolean }} [options]
 */
export function useAiChats({ enabled = true, poll = false } = {}) {
  const query = useQuery({
    queryKey: aiKeys.chats(),
    queryFn: () => aiApi.listAiChats(),
    enabled,
    ...MODERATE_TIER,
    refetchInterval: (query) =>
      poll && query.state.error?.status !== NO_CHAT_HISTORY_STATUS ? 30 * 1000 : false,
    retry: (failureCount, error) =>
      error?.status === NO_CHAT_HISTORY_STATUS || error?.status === 403 ? false : failureCount < 2,
  })
  /** False on a server without saved chats; true until the list says otherwise. */
  const supported = computed(() => query.error.value?.status !== NO_CHAT_HISTORY_STATUS)
  return { ...query, supported }
}

/** Title or pin. The cache takes the change at once, the server's answer then replaces it. */
export function useUpdateAiChat() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ chatId, changes }) => aiApi.updateAiChat(chatId, changes),
    onMutate: async ({ chatId, changes }) => {
      await queryClient.cancelQueries({ queryKey: aiKeys.chats() })
      const previous = queryClient.getQueryData(aiKeys.chats())
      queryClient.setQueryData(aiKeys.chats(), (list) =>
        list?.map((chat) => (chat.id === chatId ? { ...chat, ...changes } : chat)),
      )
      return { previous }
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(aiKeys.chats(), (list) =>
        list?.map((chat) => (chat.id === updated.id ? updated : chat)),
      )
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(aiKeys.chats(), context.previous)
      queryClient.invalidateQueries({ queryKey: aiKeys.chats() })
    },
  })
}

export function useDeleteAiChat() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ chatId }) => aiApi.deleteAiChat(chatId),
    onSuccess: async (_data, { chatId }) => {
      await queryClient.cancelQueries({ queryKey: aiKeys.chats() })
      queryClient.setQueryData(aiKeys.chats(), (list) => list?.filter((chat) => chat.id !== chatId))
    },
    onError: () => queryClient.invalidateQueries({ queryKey: aiKeys.chats() }),
  })
}

/**
 * The whole list: the WebAPI has no push for these, and the rail, the tab bar and the table all
 * read this one query, so polling costs a single request.
 *
 * @param {{ enabled?: import('vue').MaybeRefOrGetter<boolean> }} [options]
 */
export function useAiMessages({ enabled = true } = {}) {
  return useQuery({
    queryKey: aiKeys.messages(),
    queryFn: () => aiApi.getAiMessages(),
    enabled,
    ...VOLATILE_TIER,
  })
}

/**
 * Writes the answer into the cache instead of refetching, so a bulk action does not refetch once
 * per message. A poll already in flight would put the old status back, hence the cancel. A failure
 * (404, 409) means the list is out of date.
 */
export function useSetAiMessageStatus() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ messageId, status }) => aiApi.setAiMessageStatus(messageId, status),
    onSuccess: async (updated) => {
      await queryClient.cancelQueries({ queryKey: aiKeys.messages() })
      queryClient.setQueryData(aiKeys.messages(), (list) =>
        list?.map((message) => (message.id === updated.id ? updated : message)),
      )
    },
    onError: () => queryClient.invalidateQueries({ queryKey: aiKeys.messages() }),
  })
}

export function useDeleteAiMessage() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ messageId }) => aiApi.deleteAiMessage(messageId),
    onSuccess: async (_data, { messageId }) => {
      await queryClient.cancelQueries({ queryKey: aiKeys.messages() })
      queryClient.setQueryData(aiKeys.messages(), (list) =>
        list?.filter((message) => message.id !== messageId),
      )
    },
    onError: () => queryClient.invalidateQueries({ queryKey: aiKeys.messages() }),
  })
}

/** Skills, tools and disabled extras. */
export function useAiSkillsAndTools() {
  return useQuery({
    queryKey: aiKeys.skillsAndTools(),
    queryFn: () => aiApi.getAiSkillsAndTools(),
    ...MODERATE_TIER,
  })
}

export function useDisableAiItem() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ typeCode, name }) => aiApi.disableAiItem(typeCode, name),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: aiKeys.all() }),
  })
}

export function useEnableAiItem() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ typeCode, name }) => aiApi.enableAiItem(typeCode, name),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: aiKeys.all() }),
  })
}

export function useSavedPrompts() {
  return useQuery({
    queryKey: aiKeys.savedPrompts(),
    queryFn: () => aiApi.getSavedPrompts(),
    ...MODERATE_TIER,
  })
}

export function useCreateSavedPrompt() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data) => aiApi.createSavedPrompt(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: aiKeys.savedPrompts() }),
  })
}

export function useUpdateSavedPrompt() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ promptId, data }) => aiApi.updateSavedPrompt(promptId, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: aiKeys.savedPrompts() }),
  })
}

export function useDeleteSavedPrompt() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ promptId }) => aiApi.deleteSavedPrompt(promptId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: aiKeys.savedPrompts() }),
  })
}

/** Every entry the caller can read. */
export function useAiMemoryEntries() {
  return useQuery({
    queryKey: aiKeys.memory(),
    queryFn: () => aiApi.getAiMemoryEntries(),
    ...MODERATE_TIER,
  })
}

/** No `memoryId` creates; otherwise only `title`, `content` and `locked` change. */
export function useSaveAiMemoryEntry() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ memoryId, data }) =>
      memoryId != null
        ? aiApi.updateAiMemoryEntry(memoryId, data)
        : aiApi.createAiMemoryEntry(data),
    onSettled: () => queryClient.invalidateQueries({ queryKey: aiKeys.memory() }),
  })
}

export function useDeleteAiMemoryEntry() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ memoryId }) => aiApi.deleteAiMemoryEntry(memoryId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: aiKeys.memory() }),
  })
}
