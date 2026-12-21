import { describe, it, expect } from 'vitest'
import {
  buildConversationModel,
  circleLayout,
  compareAddresses,
  lineWidthScale,
} from '@/utils/trafficConversations'

function row(a, b, aToB, bToA, extra = {}) {
  return {
    HOST_A_KEY: `${a.ip}@0`,
    HOST_A_IP: a.ip,
    HOST_A_NAME: a.name ?? '',
    HOST_A_LOCAL: a.local ? 1 : 0,
    HOST_A_NODE_ID: a.nodeId ?? null,
    HOST_A_NODE: a.node ?? null,
    HOST_B_KEY: `${b.ip}@0`,
    HOST_B_IP: b.ip,
    HOST_B_NAME: b.name ?? '',
    HOST_B_LOCAL: b.local ? 1 : 0,
    HOST_B_NODE_ID: null,
    HOST_B_NODE: null,
    BYTES_A_TO_B: aToB,
    BYTES_B_TO_A: bToA,
    FLOWS: 1,
    THROUGHPUT: 0,
    APPLICATION: 'DNS',
    ...extra,
  }
}

const h1 = { ip: '10.0.0.1', name: 'srv', local: true, nodeId: 7, node: 'srv-node' }
const h2 = { ip: '10.0.0.2', local: true }
const h3 = { ip: '8.8.8.8', name: 'dns' }
const h4 = { ip: '1.1.1.1', name: 'dns' }

describe('buildConversationModel', () => {
  const rows = [
    row(h1, h3, 100, 900),
    row(h2, h3, 10, 10, { APPLICATION: 'HTTP' }),
    row(h2, h4, 1, 1, { APPLICATION: '' }),
  ]

  it('counts per-host volume over shown conversations, smallest conversation first', () => {
    const model = buildConversationModel(rows, 100, new Set())
    expect(model.totalHostCount).toBe(4)
    expect(model.conversations.map((c) => c.total)).toEqual([2, 20, 1000])
    const srv = model.hosts.find((h) => h.key === '10.0.0.1@0')
    expect(srv).toMatchObject({ bytesSent: 100, bytesReceived: 900, peers: 1, nodeId: 7 })
    expect(model.shownShare).toBe(100)
  })

  it('tells hosts with the same name apart by address', () => {
    const labels = buildConversationModel(rows, 100, new Set()).hosts.map((h) => h.label)
    expect(labels).toContain('dns (8.8.8.8)')
    expect(labels).toContain('dns (1.1.1.1)')
  })

  it('keeps the top hosts and drops hosts left without a shown peer', () => {
    const model = buildConversationModel(rows, 2, new Set())
    expect(model.hosts.map((h) => h.key).sort()).toEqual(['10.0.0.1@0', '8.8.8.8@0'])
    expect(model.conversations).toHaveLength(1)
    expect(model.shownShare).toBeCloseTo((1000 * 100) / 1022)
  })

  it('leaves hidden hosts out and counts them', () => {
    const model = buildConversationModel(rows, 100, new Set(['8.8.8.8@0']))
    expect(model.hiddenHostCount).toBe(1)
    expect(model.hosts.map((h) => h.key).sort()).toEqual(['1.1.1.1@0', '10.0.0.2@0'])
  })

  it('lists applications by volume and marks unnamed ones as other', () => {
    const model = buildConversationModel(rows, 100, new Set())
    expect(model.applications).toEqual(['DNS', 'HTTP'])
    expect(model.hasOther).toBe(true)
  })
})

describe('compareAddresses', () => {
  it('orders IPv4 numerically before IPv6, then anything else', () => {
    const sorted = ['fe80::1', '10.0.0.10', 'x', '10.0.0.9', '::1'].sort(compareAddresses)
    expect(sorted).toEqual(['10.0.0.9', '10.0.0.10', '::1', 'fe80::1', 'x'])
  })
})

describe('circleLayout', () => {
  const measure = (text) => text.length * 6
  const hosts = buildConversationModel(
    [row(h1, h3, 100, 900), row(h2, h3, 10, 10)],
    100,
    new Set(),
  ).hosts

  it('puts local hosts on the left and remote ones on the right', () => {
    const { cx, placed } = circleLayout(hosts, { width: 600, height: 400, textHeight: 16, measure })
    expect(placed.get('10.0.0.1@0').x).toBeLessThan(cx)
    expect(placed.get('8.8.8.8@0').x).toBeGreaterThan(cx)
    expect(placed.get('8.8.8.8@0').labelVisible).toBe(true)
  })

  it('splits hosts of one kind over both halves', () => {
    const remote = hosts.map((h) => ({ ...h, local: false }))
    const { cx, placed } = circleLayout(remote, { width: 600, height: 400, textHeight: 16, measure })
    const sides = [...placed.values()].map((p) => p.x < cx)
    expect(sides).toContain(true)
    expect(sides).toContain(false)
  })
})

describe('lineWidthScale', () => {
  it('maps the smallest and largest volume to the ends of the range', () => {
    const conversations = [{ total: 1 }, { total: 1000 }, { total: 1e6 }]
    const width = lineWidthScale(conversations)
    expect(width(conversations[0])).toBe(1)
    expect(width(conversations[2])).toBe(8)
  })
})
