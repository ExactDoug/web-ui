/**
 * Conversation map of a node: the node's host record on one observation point, its peers, and
 * the peers of hosts the user expands. A host shows its largest peers; the rest are one group
 * element that expands into all of them.
 */
import { toNumber } from '@/utils/trafficDisplay'

export const PEERS_PER_HOST = 10
/** Expanding further would make the map unreadable. */
export const MAX_ELEMENTS = 150

/** Group elements are keyed by their host's key with this prefix. */
export const GROUP_PREFIX = '*'

/**
 * @typedef {object} MapHost
 * @property {string} key
 * @property {string} label
 * @property {string|null} ip
 * @property {number} vlan
 * @property {number} nodeId - 0 when no node matched
 * @property {string} nodeName
 * @property {string|null} parentKey - the expanded host that brought it to the map
 */

/**
 * Peers of one host, a peer seen both as client and as server merged into one.
 *
 * @param {object[]} rows - host peers rows from `tableRecords` (PEER, VLAN, ROLE, BYTES_SENT,
 *   BYTES_RCVD, FLOWS, PEER_KEY, IP, NODE_ID)
 * @param {string} hostKey
 * @returns {Map<string, { host: MapHost, bytesAsClient: number, flowsAsClient: number,
 *   bytesAsServer: number, flowsAsServer: number, client: boolean, server: boolean }>}
 */
export function aggregatePeers(rows, hostKey) {
  const peers = new Map()
  for (const row of rows ?? []) {
    const key = row.PEER_KEY
    if (!key || key === hostKey || row.ROLE == null) continue
    let p = peers.get(key)
    if (!p) {
      p = {
        host: {
          key,
          label: row.PEER || key,
          ip: row.IP ?? null,
          vlan: toNumber(row.VLAN) ?? 0,
          nodeId: toNumber(row.NODE_ID) ?? 0,
          nodeName: row.NODE ?? '',
          parentKey: hostKey,
        },
        bytesAsClient: 0,
        flowsAsClient: 0,
        bytesAsServer: 0,
        flowsAsServer: 0,
        client: false,
        server: false,
      }
      peers.set(key, p)
    }
    const bytes = (toNumber(row.BYTES_SENT) ?? 0) + (toNumber(row.BYTES_RCVD) ?? 0)
    const flows = toNumber(row.FLOWS) ?? 0
    if (row.ROLE === 'client') {
      p.client = true
      p.bytesAsClient += bytes
      p.flowsAsClient += flows
    } else {
      p.server = true
      p.bytesAsServer += bytes
      p.flowsAsServer += flows
    }
  }
  return peers
}

/**
 * @param {object} input
 * @param {MapHost} input.root - the node's own host record
 * @param {string[]} input.expanded - host keys whose peers are shown, in expansion order
 * @param {Set<string>} input.fullyExpanded - hosts showing all peers
 * @param {Map<string, object[]>} input.peerRows - peer rows per expanded host
 * @returns {{ hosts: Map<string, MapHost>, edges: Array<{ id: string, client: string,
 *   server: string, bytes: number, flows: number }>, groups: Map<string, number>,
 *   elementCount: number }} `groups`: host key to the number of peers not shown;
 *   an edge runs from client to server
 */
export function buildConversationGraph({ root, expanded, fullyExpanded, peerRows }) {
  const hosts = new Map([[root.key, root]])
  const edges = new Map()
  const groups = new Map()
  const addEdge = (client, server, bytes, flows) => {
    const id = `${client}\u0001${server}`
    const e = edges.get(id) ?? { id, client, server, bytes: 0, flows: 0 }
    // The same conversation is reported by both of its ends when both are expanded.
    e.bytes = Math.max(e.bytes, bytes)
    e.flows = Math.max(e.flows, flows)
    edges.set(id, e)
  }

  for (const key of expanded) {
    const rows = peerRows.get(key)
    if (!rows) continue
    if (!hosts.has(key)) {
      // Expanded host no longer reached from the root.
      hosts.set(key, { key, label: key, ip: null, vlan: 0, nodeId: 0, nodeName: '', parentKey: null })
    }
    const sorted = [...aggregatePeers(rows, key).values()].sort(
      (a, b) => b.bytesAsClient + b.bytesAsServer - (a.bytesAsClient + a.bytesAsServer),
    )
    const visible = fullyExpanded.has(key) ? sorted.length : Math.min(sorted.length, PEERS_PER_HOST)
    for (const p of sorted.slice(0, visible)) {
      if (!hosts.has(p.host.key)) hosts.set(p.host.key, p.host)
      if (p.client) addEdge(p.host.key, key, p.bytesAsClient, p.flowsAsClient)
      if (p.server) addEdge(key, p.host.key, p.bytesAsServer, p.flowsAsServer)
    }
    if (visible < sorted.length) groups.set(key, sorted.length - visible)
  }
  return {
    hosts,
    edges: [...edges.values()],
    groups,
    elementCount: hosts.size + groups.size,
  }
}

/**
 * Edge width on a log scale of volume, 1 to 8 px.
 *
 * @param {number} bytes
 * @param {number} maxBytes
 * @returns {number}
 */
export function edgeWidth(bytes, maxBytes) {
  return 1 + Math.round((7 * Math.log1p(bytes)) / Math.log1p(Math.max(1, maxBytes)))
}
