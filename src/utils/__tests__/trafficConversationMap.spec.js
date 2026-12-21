import { describe, it, expect } from 'vitest'
import {
  PEERS_PER_HOST,
  aggregatePeers,
  buildConversationGraph,
  edgeWidth,
} from '@/utils/trafficConversationMap'

function peer(key, role, sent, received, extra = {}) {
  return {
    PEER: key.replace(/@.*$/, ''),
    VLAN: 0,
    ROLE: role,
    BYTES_SENT: sent,
    BYTES_RCVD: received,
    FLOWS: 1,
    PEER_KEY: key,
    IP: key.replace(/@.*$/, ''),
    NODE_ID: 0,
    NODE: null,
    ...extra,
  }
}

const root = {
  key: 'r@0',
  label: 'root',
  ip: null,
  vlan: 0,
  nodeId: 1,
  nodeName: 'root',
  parentKey: null,
}

describe('aggregatePeers', () => {
  it('merges a peer seen as client and as server and skips the host itself', () => {
    const peers = aggregatePeers(
      [
        peer('a@0', 'client', 10, 5),
        peer('a@0', 'server', 1, 1),
        peer('r@0', 'client', 99, 99),
        peer('b@0', 'server', 3, 0, { NODE_ID: 7, NODE: 'b-node' }),
      ],
      'r@0',
    )
    expect([...peers.keys()]).toEqual(['a@0', 'b@0'])
    expect(peers.get('a@0')).toMatchObject({
      client: true,
      server: true,
      bytesAsClient: 15,
      bytesAsServer: 2,
    })
    expect(peers.get('b@0').host).toMatchObject({ nodeId: 7, nodeName: 'b-node', parentKey: 'r@0' })
  })
})

describe('buildConversationGraph', () => {
  const many = Array.from({ length: PEERS_PER_HOST + 3 }, (_, i) =>
    peer(`p${i}@0`, 'client', 100 - i, 0),
  )

  it('shows the largest peers and groups the rest', () => {
    const graph = buildConversationGraph({
      root,
      expanded: ['r@0'],
      fullyExpanded: new Set(),
      peerRows: new Map([['r@0', many]]),
    })
    expect(graph.hosts.size).toBe(1 + PEERS_PER_HOST)
    expect(graph.groups.get('r@0')).toBe(3)
    expect(graph.elementCount).toBe(2 + PEERS_PER_HOST)
    expect(graph.hosts.has('p0@0')).toBe(true)
    expect(graph.hosts.has(`p${PEERS_PER_HOST}@0`)).toBe(false)
  })

  it('shows every peer of a fully expanded host', () => {
    const graph = buildConversationGraph({
      root,
      expanded: ['r@0'],
      fullyExpanded: new Set(['r@0']),
      peerRows: new Map([['r@0', many]]),
    })
    expect(graph.groups.size).toBe(0)
    expect(graph.hosts.size).toBe(1 + many.length)
  })

  it('draws edges from client to server, once for a conversation both ends report', () => {
    const graph = buildConversationGraph({
      root,
      expanded: ['r@0', 'a@0'],
      fullyExpanded: new Set(),
      peerRows: new Map([
        ['r@0', [peer('a@0', 'client', 10, 10)]],
        ['a@0', [peer('r@0', 'server', 12, 12)]],
      ]),
    })
    expect(graph.edges).toEqual([
      { id: 'a@0\u0001r@0', client: 'a@0', server: 'r@0', bytes: 24, flows: 1 },
    ])
  })

  it('keeps an expanded host that is no longer reached from the root', () => {
    const graph = buildConversationGraph({
      root,
      expanded: ['r@0', 'x@0'],
      fullyExpanded: new Set(),
      peerRows: new Map([
        ['r@0', []],
        ['x@0', [peer('y@0', 'server', 1, 1)]],
      ]),
    })
    expect(graph.hosts.get('x@0')).toMatchObject({ label: 'x@0', parentKey: null })
    expect(graph.hosts.get('y@0').parentKey).toBe('x@0')
  })
})

describe('edgeWidth', () => {
  it('runs from 1 to 8 on a log scale', () => {
    expect(edgeWidth(0, 1e6)).toBe(1)
    expect(edgeWidth(1e6, 1e6)).toBe(8)
  })
})
