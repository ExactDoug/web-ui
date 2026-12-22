import { getFixtureObject } from './objectStore.js'

// Maps 605 and 606 for the VLAN overlay: one small network, with trunks as stripes on the first
// and as color chips on the second. Nodes and ports are built from the plain node and interface
// fixtures.

const FIRST_ID = 2090001000

const VLAN_NAMES = {
  10: 'Staff',
  20: 'Printers',
  30: 'Voice',
  40: 'Guest Wi-Fi',
  50: 'Servers',
  60: 'Cameras',
  70: 'Building control',
  80: 'Storage',
  90: 'Backup',
  99: 'Management',
  200: 'VLAN0200',
}

/** Name -> position, and `switch` for one that knows its VLANs. */
const NODES = {
  'isp-router': [500, 0],
  'edge-fw': [500, 130],
  'core-sw': [500, 290, 'switch'],
  'floor1-sw': [300, 500, 'switch'],
  'floor2-sw': [700, 500, 'switch'],
  'server-sw': [980, 290, 'switch'],
  'annex-sw': [1040, 620, 'switch'],
  'phone-101': [110, 720],
  'phone-102': [220, 720],
  'phone-103': [330, 720],
  'ap-lobby': [440, 720],
  'printer-1': [550, 720],
  'phone-201': [660, 720],
  'reception-pc': [770, 720],
  'nas-1': [1170, 200],
  'nas-2': [1170, 380],
  'door-panel': [970, 800],
  'camera-1': [1110, 800],
}

const TRUNK = [10, 20, 30, 40, 60, 70, 80, 90, 99]
const DESK = [10, 30]

/** [from, port, VLANs, to, port, VLANs, extra]; a missing list is a port without VLAN data. */
const LINKS = [
  ['isp-router', 'wan0', null, 'edge-fw', 'wan1', null],
  ['edge-fw', 'lan1', null, 'core-sw', 'Gi1/0/1', [10, 20, 30, 40, 99]],
  ['core-sw', 'Gi1/0/24', [10, 20, 30, 40, 99], 'floor1-sw', 'Gi0/24', [10, 20, 30, 40, 99]],
  ['core-sw', 'Gi1/0/23', TRUNK, 'floor2-sw', 'Gi0/24', TRUNK],
  ['core-sw', 'Te1/1/1', [50, 80, 90, 99], 'server-sw', 'Te1/1/1', [50, 80, 99]],
  [
    'floor1-sw',
    'Gi0/23',
    [10, 20, 30, 99],
    'floor2-sw',
    'Gi0/23',
    [10, 20, 30, 99],
    { blocked: true },
  ],
  [
    'floor2-sw',
    'Gi0/22',
    [10, 60, 70, 99],
    'annex-sw',
    'Gi0/8',
    [60, 70, 99, 200],
    { bends: [860, 500, 860, 620] },
  ],
  ['floor1-sw', 'Gi0/1', DESK, 'phone-101', 'LAN', null],
  ['floor1-sw', 'Gi0/2', DESK, 'phone-102', 'LAN', null],
  ['floor1-sw', 'Gi0/3', DESK, 'phone-103', 'LAN', null],
  ['floor1-sw', 'Gi0/4', [30, 40, 99], 'ap-lobby', 'eth0', null],
  ['floor1-sw', 'Gi0/5', [20], 'printer-1', 'eth0', null],
  ['floor2-sw', 'Gi0/1', DESK, 'phone-201', 'LAN', null],
  ['floor2-sw', 'Gi0/2', [10], 'reception-pc', 'eth0', null],
  ['server-sw', 'Gi1/0/1', [50, 80], 'nas-1', 'eth0', null],
  ['server-sw', 'Gi1/0/2', [80], 'nas-2', 'eth0', null],
  ['annex-sw', 'Gi0/1', [70], 'door-panel', 'eth0', null],
  ['annex-sw', 'Gi0/2', [60], 'camera-1', 'eth0', null],
]

const nodeIds = new Map(Object.keys(NODES).map((name, i) => [name, FIRST_ID + i]))
const portId = (link, end) => FIRST_ID + 100 + link * 2 + end

function vlansOfSwitch(name) {
  const ids = new Set()
  for (const [from, , vlans1, to, , vlans2] of LINKS) {
    for (const id of (from === name && vlans1) || (to === name && vlans2) || []) ids.add(id)
  }
  return [...ids].sort((a, b) => a - b).map((id) => ({ id, name: VLAN_NAMES[id] ?? '', ports: [] }))
}

function buildObjects() {
  const node = getFixtureObject(505)
  const port = getFixtureObject(503)
  const objects = new Map()
  for (const [name, [, , kind]] of Object.entries(NODES)) {
    const id = nodeIds.get(name)
    objects.set(id, {
      ...node,
      id,
      guid: `vlan-map-node-${id}`,
      name,
      status: 0,
      children: [],
      capabilities: { isBridge: kind === 'switch' },
      vlans: kind === 'switch' ? vlansOfSwitch(name) : null,
    })
  }
  LINKS.forEach((link, i) => {
    const [from, port1, vlans1, to, port2, vlans2, extra] = link
    const add = (end, owner, name, vlans) =>
      objects.set(portId(i, end), {
        ...port,
        id: portId(i, end),
        guid: `vlan-map-port-${portId(i, end)}`,
        name,
        status: 0,
        vlans,
        // SpanningTreePortState: 2 = blocking, 5 = forwarding
        stpPortState: extra?.blocked && end === 1 ? 2 : 5,
        parents: [nodeIds.get(owner)],
      })
    add(0, from, port1, vlans1)
    add(1, to, port2, vlans2)
  })
  return objects
}

function buildMap(id, name, attributes) {
  const names = Object.keys(NODES)
  return {
    ...getFixtureObject(604),
    id,
    guid: `vlan-map-${id}`,
    name,
    customAttributes: Object.entries(attributes).map(([key, value]) => ({
      name: key,
      value,
      flags: { inheritable: false, redefined: false, conflict: false },
      sourceObject: 0,
    })),
    elements: names.map((node, i) => ({
      id: i + 1,
      type: 1,
      posX: NODES[node][0],
      posY: NODES[node][1],
      flags: 0,
      objectId: nodeIds.get(node),
      width: 100,
      height: 100,
    })),
    links: LINKS.map(([from, , , to, , , extra], i) => ({
      element1: names.indexOf(from) + 1,
      element2: names.indexOf(to) + 1,
      interface1: portId(i, 0),
      interface2: portId(i, 1),
      type: 0,
      name: '',
      connectorName1: '',
      connectorName2: '',
      flags: 0,
      colorSource: 0,
      color: 0,
      colorProvider: '',
      config: extra?.bends ? JSON.stringify({ routing: 3, bendPoints: extra.bends }) : '',
    })),
  }
}

let objects = null

/** @returns {object | null} */
export function vlanMapObject(id) {
  if (!objects) {
    objects = buildObjects()
    objects.set(605, buildMap(605, 'Campus VLANs', { 'map.vlanOverlay': '1' }))
    objects.set(
      606,
      buildMap(606, 'Campus VLANs, compact trunks', {
        'map.vlanOverlay': '1',
        'map.vlanChipsAbove': '3',
        'map.vlanColors': '10=#2266dd, 99=#ccbb11',
        'map.vlanData': '10',
        'map.vlanVoice': '30',
      }),
    )
  }
  const object = objects.get(id)
  if (!object || object.class !== 'NetworkMap') return object ?? null
  const own = new Set(object.customAttributes.map((a) => a.name))
  const inherited = [...folderAttributes.values()].filter((a) => !own.has(a.name))
  return { ...object, customAttributes: [...object.customAttributes, ...inherited] }
}

/** Set on the maps' folder, so on both maps unless one has its own. */
const folderAttributes = new Map()

/** `value` null removes it. Other objects than the VLAN maps and their folder are left alone. */
function setAttribute(id, name, value, inheritable = false) {
  const map = vlanMapObject(605) && objects.get(id)
  if (map?.class === 'NetworkMap') {
    map.customAttributes = map.customAttributes.filter((a) => a.name !== name)
    if (value !== null) {
      const flags = { inheritable, redefined: false, conflict: false }
      map.customAttributes.push({ name, value, flags, sourceObject: 0 })
    }
  } else if (objects.get(605).parents.includes(id)) {
    if (value === null) folderAttributes.delete(name)
    else {
      const flags = { inheritable, redefined: false, conflict: false }
      folderAttributes.set(name, { name, value, flags, sourceObject: id })
    }
  }
}

/** Object id and attribute name of `…/objects/{id}/custom-attributes/{name}`. */
function attributePath(req) {
  const parts = req.url.split('?')[0].split('/')
  return [Number(parts.at(-3)), decodeURIComponent(parts.at(-1))]
}

export async function putVlanMapAttribute(req) {
  let body = ''
  for await (const chunk of req) body += chunk
  const { value = '', inheritable = false } = JSON.parse(body || '{}')
  const [id, name] = attributePath(req)
  setAttribute(id, name, value, inheritable)
  return { name, value, inheritable }
}

export function deleteVlanMapAttribute(req, res) {
  setAttribute(...attributePath(req), null)
  res.statusCode = 204
  res.end()
}
