// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { EventEmitter } from 'node:events'
import query from '../../mocks/v1/objects/query.POST.js'
import { compileObjectFilter } from '@/utils/objectQueryScript'

// Fixture 395 is the only node whose document says isDhcpServer.
const DHCP_NODE = 395

function post(body) {
  const req = new EventEmitter()
  const rows = query(req)
  req.emit('data', JSON.stringify(body))
  req.emit('end')
  return rows
}

async function ids(input) {
  const rows = await post({ query: compileObjectFilter(input).script })
  return rows.map((row) => row.object.id)
}

describe('object query mock: capability tests', () => {
  it('answers from the node fixtures flags', async () => {
    expect(await ids({ withCapabilities: ['isDhcpServer'] })).toEqual([DHCP_NODE])
  })

  it('leaves out the nodes that have a capability that must be missing', async () => {
    const lacking = await ids({ withoutCapabilities: ['isDhcpServer'] })
    expect(lacking.length).toBeGreaterThan(0)
    expect(lacking).not.toContain(DHCP_NODE)
  })

  it('returns summaries the tree and the results table can use', async () => {
    const [row] = await post({
      query: compileObjectFilter({ withCapabilities: ['isDhcpServer'] }).script,
    })
    expect(row.object).toMatchObject({ id: DHCP_NODE, class: 'Node', name: expect.any(String) })
    expect(row.fields).toEqual({})
  })
})
