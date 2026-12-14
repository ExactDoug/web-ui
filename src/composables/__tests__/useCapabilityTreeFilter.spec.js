// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'

const data = ref(undefined)
const isLoading = ref(false)
const error = ref(null)
let request = null
const useObjectQuery = vi.fn((params) => {
  request = params
  return { data, isLoading, error }
})
vi.mock('@/queries/useObjectQueries', () => ({ useObjectQuery }))

const { useCapabilityTreeFilter } = await import('../useCapabilityTreeFilter')

function setup(tokens) {
  const state = ref({ text: '', tokens })
  return { state, filter: useCapabilityTreeFilter(state) }
}

beforeEach(() => {
  data.value = undefined
  request = null
})

describe('useCapabilityTreeFilter', () => {
  it('runs no query without a cap token', () => {
    setup([{ key: 'id', value: '12' }])
    expect(request.value).toEqual({})
  })

  it('asks the server for the nodes with the picked capability', () => {
    setup([{ key: 'cap', value: 'DHCP Server' }])
    expect(request.value.query).toContain('type == NODE')
    expect(request.value.query).toContain('($object.capabilities & 0x10000000000) != 0')
  })

  it('narrows to the nodes that have every named capability, once each', () => {
    setup([
      { key: 'cap', value: 'SNMP' },
      { key: 'cap', value: 'router' },
      { key: 'cap', value: 'isSnmp' },
    ])
    expect(request.value.query.match(/\$object\.capabilities/g)).toHaveLength(2)
  })

  it('matches the nodes the query returned', () => {
    const { filter } = setup([{ key: 'cap', value: 'DHCP Server' }])
    data.value = [{ object: { id: 395, class: 'Node' }, fields: {} }]
    expect(filter.matches({ id: 395 })).toBe(true)
    expect(filter.matches({ id: 502 })).toBe(false)
  })

  it('matches nothing until the answer arrives', () => {
    const { filter } = setup([{ key: 'cap', value: 'DHCP Server' }])
    expect(filter.matches({ id: 395 })).toBe(false)
  })

  it('names a typed value that is no capability, and runs nothing for it', () => {
    const { filter } = setup([
      { key: 'cap', value: 'DHCP Server' },
      { key: 'cap', value: 'teapot' },
    ])
    data.value = [{ object: { id: 395 } }]
    expect(filter.unknownValues.value).toEqual(['teapot'])
    expect(request.value).toEqual({})
    expect(filter.matches({ id: 395 })).toBe(false)
  })

  it('follows the filter as tokens come and go', () => {
    const { state } = setup([])
    expect(request.value).toEqual({})
    state.value = { text: '', tokens: [{ key: 'cap', value: 'Bridge' }] }
    expect(request.value.query).toContain('& 0x4) != 0')
  })
})
