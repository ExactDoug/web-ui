import { describe, it, expect } from 'vitest'
import { adaptApiNetworkMap } from '@/utils/networkMapAdapters'

const element = (id, objectId) => ({ id, type: 1, posX: 0, posY: 0, flags: 0, objectId })
const mapWith = (extra = {}) => ({
  id: 1,
  name: 'm',
  elements: [element(1, 11), element(2, 12), element(3, 13)],
  links: [{ element1: 1, element2: 2, interface1: 101, interface2: 102, type: 0 }],
  ...extra,
})
const node = (id, vlans) => ({ id, class: 'Node', name: `n${id}`, status: 0, vlans })
const port = (id, extra) => ({ id, class: 'Interface', name: `p${id}`, status: 0, ...extra })

function adapt(objects, extra) {
  return adaptApiNetworkMap(mapWith(extra), new Map(objects.map((o) => [o.id, o])))
}

describe('VLANs on a map', () => {
  it('takes the VLANs of the port at each end, null where none are listed', () => {
    const { links } = adapt([
      port(101, { vlans: [10, 20], stpPortState: 5 }),
      port(102, { vlans: [], stpPortState: 0 }),
    ])
    expect(links[0]).toMatchObject({ vlans1: [10, 20], vlans2: null, stpBlocked: false })
  })

  it('has a link blocked when the port at either end is', () => {
    const { links } = adapt([port(101, { stpPortState: 5 }), port(102, { stpPortState: 2 })])
    expect(links[0].stpBlocked).toBe(true)
  })

  it('copes with ports that did not load', () => {
    expect(adapt([]).links[0]).toMatchObject({ vlans1: null, vlans2: null, stpBlocked: false })
  })

  describe('with the ports among the status objects of the link', () => {
    const link = (extra) => ({ element1: 1, element2: 2, interface1: 0, interface2: 0, ...extra })
    const statusObjects = (...ids) => ({ config: JSON.stringify({ objectStatusList: ids }) })
    const ports = [
      port(101, { parents: [11], vlans: [20, 10] }),
      port(103, { parents: [11], vlans: [30, 10], stpPortState: 2 }),
      port(102, { parents: [12], vlans: [40] }),
      { ...node(14, []), parents: [11] },
    ]

    it('takes each port at the end its device is on', () => {
      const links = [link(statusObjects(102, 101)), link({ ...statusObjects(101), element1: 3 })]
      const adapted = adapt(ports, { links }).links
      expect(adapted[0]).toMatchObject({
        vlans1: [10, 20],
        vlans2: [40],
        portNames1: 'p101',
        portNames2: 'p102',
        stpBlocked: false,
      })
      expect(adapted[1]).toMatchObject({ vlans1: null, vlans2: null })
    })

    it('adds the VLANs of several ports at one end', () => {
      const { links } = adapt(ports, { links: [link(statusObjects(101, 103, 14, 999))] })
      expect(links[0]).toMatchObject({
        vlans1: [10, 20, 30],
        vlans2: null,
        portNames1: 'p101, p103',
        stpBlocked: true,
      })
    })

    it('keeps to the interface of the link where it has one, and adds no label', () => {
      const { links } = adapt(ports, {
        links: [link({ ...statusObjects(103, 102), interface1: 101 }), link(statusObjects(101))],
      })
      expect(links[0]).toMatchObject({ vlans1: [10, 20], vlans2: [40], stpBlocked: false })
      expect(links[1]).toMatchObject({ connectorLabel1: '', connectorLabel2: '' })
    })
  })

  it('names a VLAN as most switches do', () => {
    const { vlanNames } = adapt([
      node(11, [{ id: 10, name: 'Office', ports: [] }]),
      node(12, [
        { id: 10, name: 'Staff', ports: [] },
        { id: 20, name: '', ports: [] },
      ]),
      node(13, [{ id: 10, name: 'Staff', ports: [] }]),
    ])
    expect([...vlanNames]).toEqual([[10, 'Staff']])
  })

  it('keeps the custom attributes of the map', () => {
    const customAttributes = [{ name: 'map.vlanOverlay', value: '1' }]
    expect(adapt([], { customAttributes }).customAttributes).toEqual(customAttributes)
    expect(adapt([]).customAttributes).toEqual([])
  })
})
