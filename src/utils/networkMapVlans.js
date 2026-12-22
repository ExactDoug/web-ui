/**
 * VLAN overlay of a network map: which VLANs each link carries, taken from the port at each end,
 * and the color each VLAN gets. The settings are custom attributes of the map, so a container can
 * set them for every map below it.
 */

/** Purple, red, black and dark grey are left out: they mark link states, never a VLAN. */
export const VLAN_COLORS = [
  '#2266dd',
  '#ee8833',
  '#22aa66',
  '#ff99dd',
  '#665511',
  '#8899ff',
  '#11ccee',
  '#aa7711',
  '#445588',
  '#ccbb11',
  '#1199bb',
  '#ff55aa',
  '#007744',
  '#99bb88',
]

export const DEFAULT_VLAN_SETTINGS = Object.freeze({
  /** Drawn when the map opens, until the user switches it. */
  enabled: false,
  /** @type {Object<number, string>} VLAN id -> color */
  colors: Object.freeze({}),
  /** Token Ring and FDDI defaults that some switches list on every trunk and cannot remove. */
  hidden: Object.freeze([1002, 1003, 1004, 1005]),
  stripeWidth: 3,
  outline: true,
  /** A link with more VLANs than this is one line with color chips; 0 = always stripes. */
  chipsAbove: 0,
  chipSpacing: 400,
  chipGap: 120,
  /** Mark the VLANs that are configured at one end of a link only. */
  endMarks: true,
  /** Of the ordinary ports: VLAN ids, null = as detected. */
  dataVlans: null,
  /** A VLAN id, 0 for none, null = as detected. */
  voiceVlan: null,
})

/** The custom attributes the console writes; the rest are set by hand. */
export const DATA_VLAN_ATTRIBUTE = 'map.vlanData'
export const VOICE_VLAN_ATTRIBUTE = 'map.vlanVoice'

/** Fewer ports than this with the same VLANs are no standard. */
const MIN_STANDARD_PORTS = 3

const VLAN_ID_MAX = 4094

const isVlanId = (id) => Number.isInteger(id) && id >= 1 && id <= VLAN_ID_MAX

function parseNumber(value, fallback, min, max) {
  const number = Number.parseFloat(value)
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
}

function parseSwitch(value, fallback) {
  const text = String(value).trim().toLowerCase()
  if (['1', 'true', 'yes', 'on'].includes(text)) return true
  if (['0', 'false', 'no', 'off', 'none'].includes(text)) return false
  return fallback
}

/** `10=#2266dd, 20=#ee8833`; entries that are not a VLAN id and a hex color are skipped. */
function parseColors(value) {
  const colors = {}
  for (const match of String(value).matchAll(/(\d+)\s*[=:]\s*(#[0-9a-f]{6})\b/gi)) {
    const id = Number(match[1])
    if (isVlanId(id)) colors[id] = match[2].toLowerCase()
  }
  return colors
}

/** `1, 1002-1005`; anything without a VLAN id, such as `none`, is an empty list. */
function parseVlanList(value) {
  const ids = new Set()
  for (const [, first, last] of String(value).matchAll(/(\d+)(?:\s*-\s*(\d+))?/g)) {
    const end = Math.min(Number(last ?? first), VLAN_ID_MAX)
    for (let id = Math.max(Number(first), 1); id <= end; id++) ids.add(id)
  }
  return [...ids]
}

/** A VLAN id, or 0 for `none`. */
function parsePortVlan(value) {
  const text = String(value).trim()
  if (/^(none|0)$/i.test(text)) return 0
  return /^\d+$/.test(text) && isVlanId(Number(text)) ? Number(text) : null
}

/** `10`, or `10, 20` for more than one; an empty list for `none`. */
function parseDataVlans(value) {
  const ids = String(value)
    .match(/[^\s,]+/g)
    ?.map(parsePortVlan) ?? [null]
  return ids.includes(null) ? null : [...new Set(ids)].filter(Boolean)
}

/**
 * @param {{ name: string, value: string }[] | null | undefined} attributes - custom attributes of
 *   the map, inherited ones included
 * @returns {typeof DEFAULT_VLAN_SETTINGS}
 */
export function parseVlanSettings(attributes) {
  const byName = new Map((attributes ?? []).map((a) => [a.name, a.value]))
  const read = (name, parse, fallback) => {
    const value = byName.get(`map.${name}`)
    return value == null || value === '' ? fallback : parse(value)
  }
  const d = DEFAULT_VLAN_SETTINGS
  return {
    enabled: read('vlanOverlay', (v) => parseSwitch(v, d.enabled), d.enabled),
    colors: read('vlanColors', parseColors, d.colors),
    hidden: read('vlanHidden', parseVlanList, d.hidden),
    stripeWidth: read('vlanStripeWidth', (v) => parseNumber(v, d.stripeWidth, 1, 8), d.stripeWidth),
    outline: read('vlanOutline', (v) => parseSwitch(v, d.outline), d.outline),
    chipsAbove: read(
      'vlanChipsAbove',
      (v) => Math.floor(parseNumber(v, d.chipsAbove, 0, VLAN_ID_MAX)),
      d.chipsAbove,
    ),
    chipSpacing: read(
      'vlanChipSpacing',
      (v) => parseNumber(v, d.chipSpacing, 50, 5000),
      d.chipSpacing,
    ),
    chipGap: read('vlanChipGap', (v) => parseNumber(v, d.chipGap, 0, 5000), d.chipGap),
    endMarks: read('vlanEndMarks', (v) => parseSwitch(v, d.endMarks), d.endMarks),
    dataVlans: read('vlanData', parseDataVlans, d.dataVlans),
    voiceVlan: read('vlanVoice', parsePortVlan, d.voiceVlan),
  }
}

function union(a, b) {
  if (!b) return a
  return a ? [...new Set([...a, ...b])] : b
}

/**
 * The VLANs of one drawn line. A group carries what its members carry together, and is blocked
 * only when all of them are.
 *
 * @param {object} drawn - from buildDrawnLinks()
 * @returns {{ source: number[] | null, target: number[] | null, blocked: boolean }} null at an
 *   end the server knows no VLANs for
 */
export function drawnLineVlans(drawn) {
  const members = drawn.kind === 'group' ? drawn.members : [drawn.link]
  let source = null
  let target = null
  for (const link of members) {
    const sameWay = link.from === drawn.from
    source = union(source, sameWay ? link.vlans1 : link.vlans2)
    target = union(target, sameWay ? link.vlans2 : link.vlans1)
  }
  return { source, target, blocked: members.every((link) => !!link.stpBlocked) }
}

/**
 * One lane per VLAN, in VLAN order. `end` says where the VLAN is configured; with one end unknown
 * the other speaks for the whole link.
 *
 * @param {{ source: number[] | null, target: number[] | null, blocked: boolean }} line
 * @returns {{ id: number, end: 'both' | 'source' | 'target', blocked: boolean }[]}
 */
export function vlanLanes({ source, target, blocked }) {
  const ids = union(source, target)
  if (!ids) return []
  const compare = !!source && !!target
  return [...ids]
    .sort((a, b) => a - b)
    .map((id) => {
      let end = 'both'
      if (compare && !target.includes(id)) end = 'source'
      else if (compare && !source.includes(id)) end = 'target'
      return { id, end, blocked }
    })
}

const without = (ids, hidden) => ids && ids.filter((id) => !hidden.includes(id))

/** The visible VLANs of a port with an end device behind it; null for any other link. */
function endPortVlans({ source, target }) {
  return !!source === !!target ? null : (source ?? target)
}

/** Whole words only for the short ones: `Lobby_SIP`, not `Sipho's desk`. */
const VOICE_NAME = /voice|telephon|phone|voip|(^|[^a-z])(sip|tel)([^a-z]|$)/i

/**
 * Finds the data and the voice VLAN of the ordinary ports, from the ports with an end device:
 * the pair most of them carry together or, where no pair is usual, the VLANs most carry alone.
 * Within a pair a name tells which is voice, else data is the one more ports carry alone. With no
 * voice VLAN among the usual ones, the only VLAN of the map with a name for it is taken.
 *
 * @param {object[]} links - of the internal map
 * @param {{ hidden: readonly number[] }} settings
 * @param {Map<number, string>} [names]
 * @returns {{ data: number | null, voice: number | null, ports: number, ofPorts: number,
 *   voiceBy: 'name' | 'ports' | 'guess' | null }} `ports` of the `ofPorts` with an end device
 *   carry just these
 */
export function detectPortVlans(links, { hidden }, names = new Map()) {
  const pairs = new Map()
  const alone = new Map()
  const seen = new Set()
  let ofPorts = 0
  for (const link of links) {
    for (const id of without(union(link.vlans1, link.vlans2), hidden) ?? []) seen.add(id)
    const ids = without(endPortVlans({ source: link.vlans1, target: link.vlans2 }), hidden)
    if (!ids?.length) continue
    ofPorts++
    if (ids.length === 1) alone.set(ids[0], (alone.get(ids[0]) ?? 0) + 1)
    if (ids.length !== 2) continue
    const pair = [...ids].sort((a, b) => a - b)
    const entry = pairs.get(pair.join('+')) ?? { pair, count: 0 }
    entry.count++
    pairs.set(pair.join('+'), entry)
  }
  const soundsLikeVoice = (id) => VOICE_NAME.test(names.get(id) ?? '')
  const portsAlone = (id) => alone.get(id) ?? 0

  let data
  let voice
  let voiceBy = null
  const [usual] = [...pairs.values()]
    .filter(({ count }) => count >= MIN_STANDARD_PORTS)
    .map(({ pair, count }) => ({ pair, count, apart: portsAlone(pair[0]) + portsAlone(pair[1]) }))
    .sort((a, b) => b.count - a.count || b.apart - a.apart || a.pair[0] - b.pair[0])
  if (usual) {
    const [a, b] = usual.pair
    const lead = portsAlone(a) - portsAlone(b)
    const byName = soundsLikeVoice(a) !== soundsLikeVoice(b)
    const swap = byName ? soundsLikeVoice(a) : lead < 0
    ;[data, voice] = swap ? [b, a] : [a, b]
    voiceBy = byName ? 'name' : lead ? 'ports' : 'guess'
  } else {
    const usualAlone = [...alone]
      .filter(([, count]) => count >= MIN_STANDARD_PORTS)
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .map(([id]) => id)
    data = usualAlone.find((id) => !soundsLikeVoice(id)) ?? null
    voice = usualAlone.find(soundsLikeVoice) ?? null
    const named = [...seen].filter(soundsLikeVoice)
    if (voice === null && named.length === 1) voice = named[0]
    if (voice !== null) voiceBy = 'name'
  }

  const together = usual?.count ?? pairs.get([data, voice].sort((a, b) => a - b).join('+'))?.count
  const ports = (together ?? 0) + portsAlone(data) + portsAlone(voice)
  return { data, voice, voiceBy, ports, ofPorts }
}

/** What the map says goes before what was found. Detection never gives more than one data VLAN. */
function resolvePortVlans(settings, detected) {
  const { dataVlans, voiceVlan } = settings
  return {
    data: dataVlans ?? (detected.data === null ? [] : [detected.data]),
    voice: voiceVlan === null ? detected.voice : voiceVlan || null,
    confirmed: dataVlans !== null && voiceVlan !== null,
    detected,
  }
}

/** The server fills in names like `VLAN0010` for unnamed VLANs, which say nothing. */
function vlanName(id, name) {
  const text = (name ?? '').trim()
  return new RegExp(`^(vlan)?[\\s_-]*0*${id}$`, 'i').test(text) ? '' : text
}

/** @param {object | null | undefined} mapData - internal map */
export function mapHasVlans(mapData) {
  return (mapData?.links ?? []).some((link) => link.vlans1 || link.vlans2)
}

/**
 * Colors go by VLAN order over the whole map, so hiding a layer does not recolor the rest.
 * Colors set on the map come first and are not handed out again.
 *
 * @param {object} mapData - internal map, all layers
 * @returns {{
 *   settings: typeof DEFAULT_VLAN_SETTINGS,
 *   portVlans: { data: number[], voice: number | null, confirmed: boolean,
 *     detected: ReturnType<typeof detectPortVlans> },
 *   oneEnded: boolean, whether a link has a VLAN at one end only
 *   vlans: { id: number, name: string, color: string, links: number }[],
 *   colors: Map<number, string>,
 * }}
 */
export function buildVlanOverlay(mapData) {
  const settings = parseVlanSettings(mapData.customAttributes)
  const links = (mapData.links ?? []).filter((link) => link.from && link.to)
  const counts = new Map()
  for (const link of links) {
    const ids = without(union(link.vlans1, link.vlans2), settings.hidden) ?? []
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  const used = new Set(Object.values(settings.colors))
  const free = VLAN_COLORS.filter((color) => !used.has(color))
  const palette = free.length ? free : VLAN_COLORS
  const colors = new Map()
  let next = 0
  const vlans = [...counts.keys()]
    .sort((a, b) => a - b)
    .map((id) => {
      const color = settings.colors[id] ?? palette[next++ % palette.length]
      colors.set(id, color)
      return { id, name: vlanName(id, mapData.vlanNames?.get(id)), color, links: counts.get(id) }
    })
  const detected = detectPortVlans(links, settings, mapData.vlanNames)
  const oneEnded = links.some((link) =>
    vlanLanes({
      source: without(link.vlans1, settings.hidden),
      target: without(link.vlans2, settings.hidden),
    }).some((lane) => lane.end !== 'both'),
  )
  return { settings, portVlans: resolvePortVlans(settings, detected), oneEnded, vlans, colors }
}

/** On an ordinary port, so that the other links stand out. */
const QUIET_STRIPE_WIDTH = 2

export const CHIP_LINE_WIDTH = 4
export const CHIP_THICKNESS = 14

/** Two data VLANs on one port are unusual, so such a port is no ordinary one. */
function isOrdinaryPort(ids, { data, voice }) {
  return (
    ids.every((id) => id === voice || data.includes(id)) &&
    ids.filter((id) => data.includes(id)).length <= 1
  )
}

/**
 * @param {{ source: number[] | null, target: number[] | null, blocked: boolean }} line
 * @param {ReturnType<typeof buildVlanOverlay>} overlay
 * @param {{ quietPorts: boolean, endMarks: boolean }} options - `quietPorts` draws ports with
 *   nothing but a data and the voice VLAN thin; without `endMarks` a VLAN at one end only looks
 *   like any other
 * @returns {{ lanes: object[], mode: 'stripes' | 'chips', stripeWidth: number, outline: boolean,
 *   width: number } | null} null for a line without VLAN data; `width` is what the line takes up
 */
export function vlanLineStyle(line, overlay, { quietPorts, endMarks }) {
  const { settings, portVlans } = overlay
  const shown = {
    source: without(line.source, settings.hidden),
    target: without(line.target, settings.hidden),
    blocked: line.blocked,
  }
  const lanes = vlanLanes(shown).map((lane) => (endMarks ? lane : { ...lane, end: 'both' }))
  if (!lanes.length) return null
  if (settings.chipsAbove && lanes.length > settings.chipsAbove) {
    return { lanes, mode: 'chips', stripeWidth: 0, outline: false, width: CHIP_THICKNESS }
  }
  const port = endPortVlans(shown)
  const quiet = quietPorts && !line.blocked && !!port && isOrdinaryPort(port, portVlans)
  const stripeWidth = quiet ? QUIET_STRIPE_WIDTH : settings.stripeWidth
  const outline = settings.outline && !quiet && lanes.length > 1
  return {
    lanes,
    mode: 'stripes',
    stripeWidth,
    outline,
    width: lanes.length * stripeWidth + (outline ? 2 : 0),
  }
}

/**
 * @param {number[] | null | undefined} ids
 * @returns {string} `1, 10-12, 20`
 */
export function formatVlanList(ids) {
  const sorted = [...(ids ?? [])].sort((a, b) => a - b)
  const parts = []
  for (let i = 0; i < sorted.length; i++) {
    const first = sorted[i]
    while (sorted[i + 1] === sorted[i] + 1) i++
    const last = sorted[i]
    if (last === first) parts.push(`${first}`)
    else parts.push(last === first + 1 ? `${first}, ${last}` : `${first}-${last}`)
  }
  return parts.join(', ')
}

/**
 * @param {object | null | undefined} mapData
 * @param {number | null} vlanId
 * @returns {Set<string> | null} element ids at either end of a link that carries the VLAN
 */
export function vlanElementIds(mapData, vlanId) {
  if (vlanId == null) return null
  const ids = new Set()
  for (const link of mapData?.links ?? []) {
    if (!link.vlans1?.includes(vlanId) && !link.vlans2?.includes(vlanId)) continue
    ids.add(link.from)
    ids.add(link.to)
  }
  return ids
}

/**
 * @param {object | null | undefined} mapData
 * @param {string | null} linkId
 * @returns {{ name: string, port: string, vlans: string }[] | null} the ends of the link; null
 *   when it has no VLAN data or is a merged group
 */
export function linkVlanDetails(mapData, linkId) {
  const link = linkId && mapData?.links?.find((l) => l.id === linkId)
  if (!link || (!link.vlans1 && !link.vlans2)) return null
  const nameOf = (id) => mapData.elements.find((el) => el.id === id)?.objectName ?? ''
  return [
    {
      name: nameOf(link.from),
      port: link.connectorLabel1 || link.portNames1,
      vlans: formatVlanList(link.vlans1),
    },
    {
      name: nameOf(link.to),
      port: link.connectorLabel2 || link.portNames2,
      vlans: formatVlanList(link.vlans2),
    },
  ]
}
