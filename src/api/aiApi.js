import { get, post, put, patch, del } from './client'

/** 503 when no AI provider is configured: not a dead server, hence `suppressUnavailable`. */
export function createAiChat(body = {}) {
  return post('/v1/ai/chat', body, { suppressUnavailable: true })
}

/** Same 503 contract as `createAiChat`. */
export function sendAiMessage(chatId, message, context) {
  return post(`/v1/ai/chat/${chatId}/message`, { message, context }, { suppressUnavailable: true })
}

/**
 * Poll a chat. While `status` is `processing` the answer carries `pendingQuestion` (a question
 * the assistant is blocked on: `{ id, type: 'confirmation'|'multipleChoice', confirmationType,
 * text, context, expiresAt, options?: string[] }`, Chat::getPendingQuestion) and
 * `currentTool` (`currentFunction` before netxms 2a49dc61c1); every answer carries
 * `contextUsage` (`{ tokens, window }` or null).
 */
export function getAiChatStatus(chatId) {
  return get(`/v1/ai/chat/${chatId}/status`)
}

/**
 * Answer a pending question. `positive` drives confirmations; `selectedOption` is the index
 * into `options` for multiple choice (-1 when not applicable).
 */
export function answerAiChatQuestion(
  chatId,
  { questionId, positive = false, selectedOption = -1 },
) {
  return post(`/v1/ai/chat/${chatId}/answer`, { questionId, positive, selectedOption })
}

/** On a server with saved chats this also drops the chat from the saved list (title, pin). */
export function clearAiChat(chatId) {
  return post(`/v1/ai/chat/${chatId}/clear`)
}

/**
 * @typedef {object} AiChatSummary
 * @property {number} id
 * @property {string} title
 * @property {boolean} pinned
 * @property {number|null} incidentId
 * @property {string|null} created - ISO time
 * @property {string|null} lastUpdated - ISO time of the last completed request
 * @property {{ tokens: number, window: number|null }|null} contextUsage
 */

/** @returns {AiChatSummary} */
export function adaptAiChatSummary(raw) {
  return {
    id: raw.id,
    title: raw.title ?? '',
    pinned: raw.pinned === true,
    // The server sends 0 for a chat bound to no incident.
    incidentId: raw.incidentId || null,
    created: raw.created ?? null,
    lastUpdated: raw.lastUpdated ?? null,
    contextUsage: raw.contextUsage ?? null,
  }
}

/**
 * The caller's saved chats, newest first. A chat is saved after its first completed request.
 * Servers before netxms 9f6c1bff89 answer 405.
 *
 * @returns {Promise<AiChatSummary[]>}
 */
export async function listAiChats() {
  const list = await get('/v1/ai/chat')
  return (list ?? []).map(adaptAiChatSummary)
}

/**
 * A saved chat with its prompts and final answers (no tool steps). The messages of a request
 * still running are not in it. 404 until the first request completes.
 *
 * @returns {Promise<AiChatSummary & { messages: Array<{ role: 'user'|'assistant', text: string, timestamp: string }> }>}
 */
export async function getAiChat(chatId) {
  const raw = await get(`/v1/ai/chat/${chatId}`)
  return { ...adaptAiChatSummary(raw), messages: raw.messages ?? [] }
}

/**
 * @param {number} chatId
 * @param {{ title?: string, pinned?: boolean }} changes - a blank title is refused (400)
 * @returns {Promise<AiChatSummary>}
 */
export async function updateAiChat(chatId, changes) {
  return adaptAiChatSummary(await patch(`/v1/ai/chat/${chatId}`, changes))
}

/** Deletes the chat and its saved copy. */
export function deleteAiChat(chatId) {
  return del(`/v1/ai/chat/${chatId}`)
}

/**
 * What AI tasks left for the caller, without the expired ones. `status` is per caller: a pending
 * message the caller has read answers `read`, and an approval request can be decided in both.
 */
export function getAiMessages() {
  return get('/v1/ai/messages')
}

/**
 * Answers the updated message. 409: not an approval request, or already decided. 404: expired or
 * deleted. Nothing undoes `read`.
 *
 * @param {number} messageId
 * @param {'read'|'approved'|'rejected'} status
 */
export function setAiMessageStatus(messageId, status) {
  return put(`/v1/ai/messages/${messageId}/status`, { status })
}

/** For every recipient. Only the task's initiator or "manage AI tasks" may. */
export function deleteAiMessage(messageId) {
  return del(`/v1/ai/messages/${messageId}`)
}

const LEGACY_MODES = { loaded: 'load', delegated: 'worker' }
const LEGACY_TYPES = { S: 'skill', F: 'tool' }

/**
 * @typedef {object} AiSkillsAndTools
 * @property {Array<{ name: string, description: string, disabled: boolean,
 *   supportsWorker: boolean, defaultMode: 'load'|'worker' }>} skills
 * @property {Array<{ name: string, description: string, disabled: boolean,
 *   parameters: Array<{ name: string, type: string, description: string }> }>} tools
 * @property {Array<{ type: 'skill'|'tool', name: string }>} disabledExtras
 * @property {{ skill: string, tool: string }} typeCodes - item types the stop-list routes of
 *   this server take
 */

/**
 * Servers before netxms 2a49dc61c1 (7.1 included) answer `skills-and-functions`: `functions`,
 * `supportsDelegation`, modes loaded/delegated, item types S/F.
 *
 * @param {object} raw
 * @param {boolean} legacy - the answer came from `skills-and-functions`
 * @returns {AiSkillsAndTools}
 */
export function adaptAiSkillsAndTools(raw, legacy) {
  const skills = (raw?.skills ?? []).map((skill) => {
    const mode = skill.defaultMode ?? 'load'
    return {
      ...skill,
      supportsWorker: !!(skill.supportsWorker ?? skill.supportsDelegation),
      defaultMode: LEGACY_MODES[mode] ?? mode,
    }
  })
  return {
    skills,
    tools: raw?.tools ?? raw?.functions ?? [],
    disabledExtras: (raw?.disabledExtras ?? []).map((item) => ({
      ...item,
      type: LEGACY_TYPES[item.type] ?? item.type,
    })),
    typeCodes: legacy ? { skill: 'S', tool: 'F' } : { skill: 'skill', tool: 'tool' },
  }
}

/** @returns {Promise<AiSkillsAndTools>} */
export async function getAiSkillsAndTools() {
  try {
    return adaptAiSkillsAndTools(await get('/v1/ai/skills-and-tools'), false)
  } catch (err) {
    if (err?.status !== 404) throw err
  }
  return adaptAiSkillsAndTools(await get('/v1/ai/skills-and-functions'), true)
}

/** @param {string} typeCode - from {@link AiSkillsAndTools} `typeCodes` */
export function disableAiItem(typeCode, name) {
  return post('/v1/ai/disabled-items', { type: typeCode, name })
}

/** @param {string} typeCode - from {@link AiSkillsAndTools} `typeCodes` */
export function enableAiItem(typeCode, name) {
  return del(`/v1/ai/disabled-items/${encodeURIComponent(typeCode)}/${encodeURIComponent(name)}`)
}

export function getSavedPrompts() {
  return get('/v1/ai/saved-prompts')
}

export function createSavedPrompt(data) {
  return post('/v1/ai/saved-prompts', data)
}

export function updateSavedPrompt(promptId, data) {
  return put(`/v1/ai/saved-prompts/${promptId}`, data)
}

export function deleteSavedPrompt(promptId) {
  return del(`/v1/ai/saved-prompts/${promptId}`)
}

/**
 * AI memory entries the caller can read: environment entries, the caller's own user entries,
 * entries of objects the caller can read; everything with "manage AI memory".
 *
 * @param {{ scope?: 'environment'|'user'|'object', scopeId?: number }} [params]
 */
export function getAiMemoryEntries(params = {}) {
  const qs = new URLSearchParams()
  if (params.scope) qs.set('scope', params.scope)
  if (params.scopeId != null) qs.set('scopeId', String(params.scopeId))
  const query = qs.toString()
  return get(`/v1/ai/memory${query ? `?${query}` : ''}`)
}

/**
 * Title must be unique within the scope (409 otherwise). `scopeId` is the user for user scope
 * (defaults to the caller) and the object for object scope.
 *
 * @param {{ scope: string, scopeId?: number, title: string, content: string,
 *   locked?: boolean }} data
 */
export function createAiMemoryEntry(data) {
  return post('/v1/ai/memory', data)
}

/** Changes only the fields given: `title`, `content`, `locked`. */
export function updateAiMemoryEntry(memoryId, data) {
  return patch(`/v1/ai/memory/${memoryId}`, data)
}

export function deleteAiMemoryEntry(memoryId) {
  return del(`/v1/ai/memory/${memoryId}`)
}
