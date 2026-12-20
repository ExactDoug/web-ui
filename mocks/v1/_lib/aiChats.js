/**
 * In-memory AI chats with the server's rules for saved chats (netxms 9111e23c12, 9f6c1bff89,
 * ccd316bd34): a chat is listed after its first answer, titled from its first prompt and
 * retitled a few seconds later, clear drops it from the list, delete forgets it. A question is
 * answered with a canned reply after a short "processing" phase.
 */

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const ANSWER_DELAY_MS = 2500
const TITLE_DELAY_MS = 4000
const MAX_PROMPT_TITLE = 80
const CONTEXT_WINDOW = 200000

let chats = null
let nextId = 200

function iso(ms) {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

function exchange(at, prompt, answer) {
  return [
    { role: 'user', text: prompt, time: at },
    { role: 'assistant', text: answer, time: at + 40 * 1000 },
  ]
}

function seeded(id, { title, ago, pinned = false, incidentId = 0, exchanges }) {
  const now = Date.now()
  const messages = exchanges.flatMap(([offset, prompt, answer]) =>
    exchange(now - ago + offset, prompt, answer),
  )
  return {
    id,
    incidentId,
    title,
    titleSource: 'generated',
    pinned,
    created: now - ago,
    lastUpdated: messages.at(-1).time,
    tokens: 1800 * exchanges.length,
    messages,
    saved: true,
    state: 'idle',
  }
}

function seed() {
  const list = [
    seeded(101, {
      title: 'Core switch uplink flapping',
      ago: 25 * MINUTE,
      exchanges: [
        [
          0,
          'Why does core-sw-1 keep losing its uplink?',
          'The uplink on **core-sw-1** (port Gi1/0/48) went down and up 14 times in the last ' +
            'hour. The interface error counters grow with each flap:\n\n' +
            '| Counter | Last hour |\n| --- | --- |\n| CRC errors | 18422 |\n| Link flaps | 14 |\n\n' +
            'That pattern points at the physical layer: the cable or the optic.',
        ],
        [
          5 * MINUTE,
          'Which optic is it?',
          'A 10GBASE-LR module, serial `FNS19281XKQ`. Its receive power is -14.2 dBm, close to ' +
            'the -14.4 dBm limit. Cleaning the connector or replacing the optic should help.',
        ],
      ],
    }),
    seeded(102, {
      title: 'Disk space alert on db-02',
      ago: 2 * HOUR,
      incidentId: 12,
      exchanges: [
        [
          0,
          'What fills the disk on db-02?',
          'The `/var/lib/postgresql` volume grew 40 GB in two days. Most of it is WAL files kept ' +
            'for a replication slot that no standby has read since Monday.',
        ],
      ],
    }),
    seeded(103, {
      title: 'Weekly capacity review of the access layer',
      ago: 3 * DAY,
      pinned: true,
      exchanges: [
        [
          0,
          'Review the access switches for capacity problems',
          'Three switches are worth a look:\n\n' +
            '1. `access-sw-04`: CRC errors on port 12 for 6 days.\n' +
            '2. `access-sw-11`: fan speed above its baseline for 2 days.\n' +
            '3. `access-sw-17`: uplink at 92% during the nightly backups.',
        ],
      ],
    }),
    seeded(104, {
      title:
        'Why did the backup window on the storage cluster overrun three nights in a row last week',
      ago: 6 * DAY,
      exchanges: [
        [
          0,
          'Why did the backups overrun last week?',
          'The backup jobs started on time but ran at half their usual throughput: the storage ' +
            'cluster was rebuilding a failed disk at the same time.',
        ],
      ],
    }),
    seeded(105, {
      title: 'SNMP credentials for the new branch routers',
      ago: 12 * DAY,
      exchanges: [
        [
          0,
          'Which SNMP credentials do the branch routers answer to?',
          'All six answer to the SNMPv3 user `monitor` with SHA and AES. None answers to the ' +
            'community strings in the default list.',
        ],
      ],
    }),
  ]
  return new Map(list.map((chat) => [chat.id, chat]))
}

function load() {
  chats ??= seed()
  return chats
}

/** @param {import('http').IncomingMessage} req */
export function chatIdFromUrl(req) {
  return Number(req.url.match(/\/ai\/chat\/(\d+)/)?.[1])
}

function promptTitle(prompt) {
  const flat = prompt.replace(/\s+/g, ' ').trim()
  return flat.length > MAX_PROMPT_TITLE ? `${flat.slice(0, MAX_PROMPT_TITLE - 3)}...` : flat
}

/** What the server's title model would make of the first prompt, roughly. */
function generatedTitle(prompt) {
  const words = prompt
    .replace(/[?.!]+$/, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)
    .join(' ')
  return `Investigation: ${words}`
}

function answerFor(prompt, context) {
  const about = context?.object_name ? ` on **${context.object_name}**` : ''
  return (
    `I looked into "${prompt}"${about}.\n\n` +
    '- No active alarms point at a cause yet.\n' +
    '- The last configuration poll finished without errors.\n\n' +
    'This is a canned answer from the mock server.'
  )
}

/** Moves time-driven state forward: finished answers, generated titles. */
function advance(chat) {
  const now = Date.now()
  if (chat.state === 'processing' && now >= chat.readyAt) {
    const firstAnswer = !chat.saved
    chat.messages.push(
      { role: 'user', text: chat.prompt, time: chat.promptAt },
      { role: 'assistant', text: chat.result, time: now },
    )
    chat.lastUpdated = now
    chat.tokens += 1800
    chat.saved = true
    chat.state = 'completed'
    if (firstAnswer) {
      chat.title = promptTitle(chat.prompt)
      chat.titleSource = 'prompt'
      chat.titleAt = now + TITLE_DELAY_MS
      chat.firstPrompt = chat.prompt
    }
  }
  if (chat.titleSource === 'prompt' && now >= chat.titleAt) {
    chat.title = generatedTitle(chat.firstPrompt)
    chat.titleSource = 'generated'
  }
}

function summary(chat) {
  return {
    id: chat.id,
    title: chat.title,
    pinned: chat.pinned,
    incidentId: chat.incidentId,
    created: iso(chat.created),
    lastUpdated: iso(chat.lastUpdated),
    contextUsage: chat.tokens ? { tokens: chat.tokens, window: CONTEXT_WINDOW } : null,
  }
}

function notFound() {
  return { error: 404, reason: 'Chat not found' }
}

export function createChat({ incidentId = 0 } = {}) {
  const id = nextId++
  const now = Date.now()
  load().set(id, {
    id,
    incidentId: incidentId || 0,
    title: '',
    titleSource: null,
    pinned: false,
    created: now,
    lastUpdated: now,
    tokens: 0,
    messages: [],
    saved: false,
    state: 'idle',
  })
  return { chatId: id, created: iso(now) }
}

export function listChats() {
  const saved = [...load().values()].filter((chat) => {
    advance(chat)
    return chat.saved
  })
  return saved.sort((a, b) => b.lastUpdated - a.lastUpdated).map(summary)
}

/** @returns {{ chat?: object, error?: number, reason?: string }} */
export function getChat(id) {
  const chat = load().get(id)
  if (!chat) return notFound()
  advance(chat)
  if (!chat.saved) return notFound()
  return {
    chat: {
      ...summary(chat),
      messages: chat.messages.map((m) => ({ timestamp: iso(m.time), role: m.role, text: m.text })),
    },
  }
}

export function sendMessage(id, { message, context }) {
  const chat = load().get(id)
  if (!chat) return notFound()
  advance(chat)
  if (!message) return { error: 400, reason: 'Message is required' }
  if (chat.state === 'processing') return { error: 409, reason: 'Request already in progress' }
  const now = Date.now()
  chat.state = 'processing'
  chat.prompt = message
  chat.promptAt = now
  chat.readyAt = now + ANSWER_DELAY_MS
  chat.result = answerFor(message, context)
  return { status: 'processing' }
}

export function chatStatus(id) {
  const chat = load().get(id)
  if (!chat) return notFound()
  advance(chat)
  const contextUsage = chat.tokens ? { tokens: chat.tokens, window: CONTEXT_WINDOW } : null
  if (chat.state === 'processing') {
    const halfway = Date.now() >= chat.readyAt - ANSWER_DELAY_MS / 2
    return {
      status: {
        status: 'processing',
        pendingQuestion: null,
        currentTool: halfway ? 'get-alarm-list' : null,
        contextUsage,
      },
    }
  }
  if (chat.state === 'completed') {
    // As the server: the answer is handed out once.
    chat.state = 'idle'
    return { status: { status: 'completed', response: chat.result, contextUsage } }
  }
  return { status: { status: 'idle', contextUsage } }
}

export function updateChat(id, { title, pinned }) {
  const chat = load().get(id)
  if (!chat) return notFound()
  advance(chat)
  if (!chat.saved) return notFound()
  if (title !== undefined) {
    if (typeof title !== 'string' || !title.trim()) return { error: 400, reason: 'Invalid chat title' }
    chat.title = title.trim()
    chat.titleSource = 'user'
  }
  if (pinned !== undefined) {
    if (typeof pinned !== 'boolean') {
      return { error: 400, reason: 'Invalid value of "pinned" field' }
    }
    chat.pinned = pinned
  }
  return { chat: summary(chat) }
}

export function deleteChat(id) {
  return load().delete(id) ? {} : notFound()
}

/** As the server: the saved copy goes too, and the chat is saved anew after its next answer. */
export function clearChat(id) {
  const chat = load().get(id)
  if (!chat) return notFound()
  Object.assign(chat, {
    messages: [],
    saved: false,
    pinned: false,
    title: '',
    titleSource: null,
    tokens: 0,
    state: 'idle',
  })
  return {}
}
