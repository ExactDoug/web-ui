/**
 * Conversation circle of an observation point: the largest hosts on a ring, local ones on the
 * left and remote ones on the right, each conversation a curve through the inside of the ring.
 */
import { toNumber } from '@/utils/trafficDisplay'

export const MAX_LEGEND_APPLICATIONS = 8
/** Above this many conversations, lines are thinner and translucent. */
export const DENSE_CONVERSATION_COUNT = 300

/**
 * @typedef {object} ConversationHost
 * @property {string} key - analyzer host key, unique within an observation point
 * @property {string} ip
 * @property {string} name
 * @property {string} label - name, or address; same names get the address appended
 * @property {boolean} local
 * @property {number} nodeId - 0 when no node matched
 * @property {string} nodeName
 * @property {number} bytesSent - over the shown conversations
 * @property {number} bytesReceived
 * @property {number} peers
 */

/**
 * @typedef {object} Conversation
 * @property {string} id
 * @property {ConversationHost} a
 * @property {ConversationHost} b
 * @property {number} bytesAtoB
 * @property {number} bytesBtoA
 * @property {number} total
 * @property {number} flows
 * @property {number} throughput - bps
 * @property {string} application
 */

/**
 * @param {object[]} rows - `Conversations(N)` rows from `tableRecords`
 * @param {number} maxHosts
 * @param {Set<string>} hiddenKeys
 * @returns {{ hosts: ConversationHost[], conversations: Conversation[], applications: string[],
 *   hasOther: boolean, totalHostCount: number, hiddenHostCount: number, shownShare: number }}
 *   conversations smallest first, so the largest draw on top; `applications` by volume,
 *   at most MAX_LEGEND_APPLICATIONS; `shownShare` in percent of the volume read
 */
export function buildConversationModel(rows, maxHosts, hiddenKeys) {
  const all = new Map()
  const host = (row, side) => {
    const key = row[`HOST_${side}_KEY`]
    let h = all.get(key)
    if (!h) {
      const name = row[`HOST_${side}_NAME`] ?? ''
      const ip = row[`HOST_${side}_IP`] ?? String(key).replace(/@.*$/, '')
      h = {
        key,
        ip,
        name,
        label: name || ip,
        local: toNumber(row[`HOST_${side}_LOCAL`]) > 0,
        nodeId: toNumber(row[`HOST_${side}_NODE_ID`]) ?? 0,
        nodeName: row[`HOST_${side}_NODE`] ?? '',
        bytesSent: 0,
        bytesReceived: 0,
        peers: 0,
        volume: 0,
      }
      all.set(key, h)
    }
    return h
  }

  let totalBytes = 0
  const conversations = (rows ?? [])
    .filter((row) => row.HOST_A_KEY != null && row.HOST_B_KEY != null)
    .map((row, index) => {
      const bytesAtoB = toNumber(row.BYTES_A_TO_B) ?? 0
      const bytesBtoA = toNumber(row.BYTES_B_TO_A) ?? 0
      const c = {
        id: String(index),
        a: host(row, 'A'),
        b: host(row, 'B'),
        bytesAtoB,
        bytesBtoA,
        total: bytesAtoB + bytesBtoA,
        flows: toNumber(row.FLOWS) ?? 0,
        throughput: toNumber(row.THROUGHPUT) ?? 0,
        application: row.APPLICATION ?? '',
      }
      totalBytes += c.total
      c.a.volume += c.total
      c.b.volume += c.total
      return c
    })

  let hiddenHostCount = 0
  const candidates = []
  for (const h of all.values()) {
    if (hiddenKeys.has(h.key)) hiddenHostCount++
    else candidates.push(h)
  }
  candidates.sort((x, y) => y.volume - x.volume)
  const shown = new Set(candidates.slice(0, maxHosts))

  // Per-host figures count only conversations between shown hosts.
  const shownConversations = conversations.filter((c) => shown.has(c.a) && shown.has(c.b))
  const applicationBytes = new Map()
  let shownBytes = 0
  for (const c of shownConversations) {
    shownBytes += c.total
    c.a.bytesSent += c.bytesAtoB
    c.a.bytesReceived += c.bytesBtoA
    c.a.peers++
    c.b.bytesSent += c.bytesBtoA
    c.b.bytesReceived += c.bytesAtoB
    c.b.peers++
    applicationBytes.set(c.application, (applicationBytes.get(c.application) ?? 0) + c.total)
  }

  // Hosts whose peers are all hidden or outside the top N are not drawn.
  const hosts = [...shown].filter((h) => h.peers > 0)
  const labelCount = new Map()
  for (const h of hosts) labelCount.set(h.label, (labelCount.get(h.label) ?? 0) + 1)
  for (const h of hosts) {
    if (labelCount.get(h.label) > 1 && h.label !== h.ip) h.label = `${h.label} (${h.ip})`
  }

  shownConversations.sort((x, y) => x.total - y.total)
  const applications = [...applicationBytes.keys()]
    .filter((a) => a !== '')
    .sort((x, y) => applicationBytes.get(y) - applicationBytes.get(x))
    .slice(0, MAX_LEGEND_APPLICATIONS)
  const legendSet = new Set(applications)

  return {
    hosts,
    conversations: shownConversations,
    applications,
    hasOther: shownConversations.some((c) => !legendSet.has(c.application)),
    totalHostCount: all.size,
    hiddenHostCount,
    shownShare: totalBytes > 0 ? (shownBytes * 100) / totalBytes : 0,
  }
}

/**
 * IPv4 before IPv6, each in numeric order; anything else last, by text.
 *
 * @param {string} ip
 * @returns {Array<number>|null}
 */
function addressKey(ip) {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return [4, ...ip.split('.').map(Number)]
  if (ip.includes(':')) {
    const [head, tail = ''] = ip.split('::')
    const left = head ? head.split(':') : []
    const right = tail ? tail.split(':') : []
    const groups = ip.includes('::')
      ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
      : left
    const parsed = groups.map((g) => parseInt(g, 16))
    if (parsed.length === 8 && parsed.every(Number.isFinite)) return [6, ...parsed]
  }
  return null
}

/** @returns {number} */
export function compareAddresses(ip1, ip2) {
  const k1 = addressKey(ip1)
  const k2 = addressKey(ip2)
  if (!k1 || !k2) return k1 ? -1 : k2 ? 1 : String(ip1).localeCompare(String(ip2))
  for (let i = 0; i < Math.max(k1.length, k2.length); i++) {
    const d = (k1[i] ?? 0) - (k2[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

export const DOT_RADIUS = 4
const LABEL_GAP = 6
const MAX_LABEL_WIDTH = 220

/**
 * Positions on the ring and labels that fit without overlapping (largest hosts first; the rest
 * are labelled only while related to the focus).
 *
 * @param {ConversationHost[]} hosts
 * @param {{ width: number, height: number, textHeight: number,
 *   measure: (text: string) => number }} area - `measure` gives the width of a label in px
 * @returns {{ cx: number, cy: number, radius: number, placed: Map<string, { x: number, y: number,
 *   leftSide: boolean, text: string, labelWidth: number, labelVisible: boolean }> }} by host key
 */
export function circleLayout(hosts, { width, height, textHeight, measure }) {
  let left = hosts.filter((h) => h.local)
  let right = hosts.filter((h) => !h.local)
  const byAddress = (x, y) => compareAddresses(x.ip, y.ip)
  // All hosts on one side would leave half of the ring empty.
  if (!left.length || !right.length) {
    const all = [...(left.length ? left : right)].sort(byAddress)
    const half = Math.ceil(all.length / 2)
    left = all.slice(0, half)
    right = all.slice(half)
  } else {
    left.sort(byAddress)
    right.sort(byAddress)
  }

  const texts = new Map(hosts.map((h) => [h.key, shorten(h.label, MAX_LABEL_WIDTH, measure)]))
  const labelWidth = Math.max(0, ...[...texts.values()].map((t) => measure(t)))
  const radius = Math.max(
    20,
    Math.min((width - 2 * (labelWidth + LABEL_GAP + DOT_RADIUS)) / 2, height / 2 - textHeight / 2),
  )
  const cx = width / 2
  const cy = height / 2

  const placed = new Map()
  for (const [side, leftSide] of [
    [left, true],
    [right, false],
  ]) {
    const count = side.length
    side.forEach((h, i) => {
      // The halves keep a gap where they meet.
      const dy = radius * 0.96 * (-1 + (2 * i + 1) / count)
      const dx = Math.sqrt(Math.max(0, radius * radius - dy * dy))
      const text = texts.get(h.key)
      placed.set(h.key, {
        x: leftSide ? cx - dx : cx + dx,
        y: cy + dy,
        leftSide,
        text,
        labelWidth: measure(text),
        labelVisible: false,
      })
    })
    const boxes = []
    for (const h of [...side].sort((x, y) => y.bytesSent + y.bytesReceived - (x.bytesSent + x.bytesReceived))) {
      const p = placed.get(h.key)
      const box = labelBox(p, textHeight)
      if (!boxes.some((b) => intersects(b, box))) {
        boxes.push(box)
        p.labelVisible = true
      }
    }
  }
  return { cx, cy, radius, placed }
}

/**
 * @param {{ x: number, y: number, leftSide: boolean, labelWidth: number }} p
 * @param {number} textHeight
 * @returns {{ x: number, y: number, width: number, height: number }}
 */
export function labelBox(p, textHeight) {
  return {
    x: p.leftSide ? p.x - DOT_RADIUS - LABEL_GAP - p.labelWidth : p.x + DOT_RADIUS + LABEL_GAP,
    y: p.y - textHeight / 2,
    width: p.labelWidth,
    height: textHeight,
  }
}

function intersects(r1, r2) {
  return (
    r1.x < r2.x + r2.width &&
    r2.x < r1.x + r1.width &&
    r1.y < r2.y + r2.height &&
    r2.y < r1.y + r1.height
  )
}

function shorten(text, width, measure) {
  if (measure(text) <= width) return text
  let len = text.length
  while (len > 1 && measure(text.slice(0, len) + '\u2026') > width) len--
  return text.slice(0, len) + '\u2026'
}

/**
 * Quadratic curve between two hosts, pulled towards the centre.
 *
 * @returns {string} SVG path data
 */
export function conversationPath(p1, p2, cx, cy) {
  const mx = (p1.x + p2.x) / 2
  const my = (p1.y + p2.y) / 2
  const qx = cx + (mx - cx) * 0.25
  const qy = cy + (my - cy) * 0.25
  return `M${p1.x.toFixed(1)},${p1.y.toFixed(1)}Q${qx.toFixed(1)},${qy.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`
}

/**
 * Line width on a log scale of volume.
 *
 * @param {Conversation[]} conversations - smallest first
 * @returns {(c: Conversation) => number}
 */
export function lineWidthScale(conversations) {
  const maxWidth = conversations.length > DENSE_CONVERSATION_COUNT ? 4 : 8
  if (!conversations.length) return () => maxWidth / 2
  const min = Math.log1p(conversations[0].total)
  const max = Math.log1p(conversations[conversations.length - 1].total)
  if (max <= min) return () => maxWidth / 2
  return (c) => 1 + Math.round(((maxWidth - 1) * (Math.log1p(c.total) - min)) / (max - min))
}
