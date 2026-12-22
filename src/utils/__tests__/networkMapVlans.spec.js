import { describe, it, expect } from 'vitest'
import {
  CHIP_THICKNESS,
  DEFAULT_VLAN_SETTINGS,
  VLAN_COLORS,
  buildVlanOverlay,
  detectPortVlans,
  drawnLineVlans,
  formatVlanList,
  linkVlanDetails,
  mapHasVlans,
  parseVlanSettings,
  vlanElementIds,
  vlanLanes,
  vlanLineStyle,
} from '@/utils/networkMapVlans'

const attrs = (values) => Object.entries(values).map(([name, value]) => ({ name, value }))
const link = (id, vlans1, vlans2, extra = {}) => ({
  id,
  from: `${id}-a`,
  to: `${id}-b`,
  vlans1,
  vlans2,
  stpBlocked: false,
  ...extra,
})
const line = (source, target, blocked = false) => ({ source, target, blocked })

describe('parseVlanSettings', () => {
  it('uses the defaults for a map that sets nothing', () => {
    expect(parseVlanSettings(null)).toEqual(DEFAULT_VLAN_SETTINGS)
    expect(parseVlanSettings(attrs({ 'map.vlanStripeWidth': '', other: '7' }))).toEqual(
      DEFAULT_VLAN_SETTINGS,
    )
  })

  it('reads every setting', () => {
    const settings = parseVlanSettings(
      attrs({
        'map.vlanOverlay': 'yes',
        'map.vlanColors': '10=#2266DD, 20:#ee8833',
        'map.vlanHidden': '1, 1002-1004',
        'map.vlanStripeWidth': '4',
        'map.vlanOutline': 'off',
        'map.vlanChipsAbove': '5',
        'map.vlanChipSpacing': '300',
        'map.vlanChipGap': '80',
        'map.vlanEndMarks': '0',
        'map.vlanData': '10',
        'map.vlanVoice': 'none',
      }),
    )
    expect(settings).toEqual({
      enabled: true,
      colors: { 10: '#2266dd', 20: '#ee8833' },
      hidden: [1, 1002, 1003, 1004],
      stripeWidth: 4,
      outline: false,
      chipsAbove: 5,
      chipSpacing: 300,
      chipGap: 80,
      endMarks: false,
      dataVlans: [10],
      voiceVlan: 0,
    })
  })

  it('keeps the default for a value it cannot read, and stays within limits', () => {
    const settings = parseVlanSettings(
      attrs({
        'map.vlanOverlay': 'maybe',
        'map.vlanColors': '10=blue, 5000=#ffffff',
        'map.vlanStripeWidth': '900',
        'map.vlanChipsAbove': 'many',
      }),
    )
    expect(settings).toMatchObject({ enabled: false, colors: {}, stripeWidth: 8, chipsAbove: 0 })
  })

  it('takes "none" for an empty list', () => {
    expect(parseVlanSettings(attrs({ 'map.vlanHidden': 'none' })).hidden).toEqual([])
  })

  it('goes back to detection for a data or voice VLAN that is not one', () => {
    for (const value of ['5000', '-3', 'office', '10, office', ',']) {
      const settings = parseVlanSettings(attrs({ 'map.vlanData': value, 'map.vlanVoice': value }))
      expect([settings.dataVlans, settings.voiceVlan]).toEqual([null, null])
    }
  })

  it('takes more than one data VLAN, but one voice VLAN', () => {
    const read = (value) =>
      parseVlanSettings(attrs({ 'map.vlanData': value, 'map.vlanVoice': value }))
    expect(read('171, 10,10')).toMatchObject({ dataVlans: [171, 10], voiceVlan: null })
    expect(read('none')).toMatchObject({ dataVlans: [], voiceVlan: 0 })
  })

  it('does not run past the last VLAN id in a range', () => {
    const { hidden } = parseVlanSettings(attrs({ 'map.vlanHidden': '4093-99999999' }))
    expect(hidden).toEqual([4093, 4094])
  })
})

describe('drawnLineVlans', () => {
  it('takes both ends of a single link', () => {
    const drawn = { kind: 'link', from: 'x-a', link: link('x', [1], [1, 2], { stpBlocked: true }) }
    expect(drawnLineVlans(drawn)).toEqual({ source: [1], target: [1, 2], blocked: true })
  })

  it('joins the members of a group, turning those stored the other way round', () => {
    const members = [
      { ...link('l0', [10], [10]), from: 'a', to: 'b' },
      { ...link('l1', [30], [20]), from: 'b', to: 'a' },
    ]
    expect(drawnLineVlans({ kind: 'group', from: 'a', members })).toEqual({
      source: [10, 20],
      target: [10, 30],
      blocked: false,
    })
  })

  it('has a group blocked only when every member is', () => {
    const member = (stpBlocked) => ({ ...link('l', [1], [1], { stpBlocked }), from: 'a' })
    const blocked = (...states) =>
      drawnLineVlans({ kind: 'group', from: 'a', members: states.map(member) }).blocked
    expect(blocked(true, false)).toBe(false)
    expect(blocked(true, true)).toBe(true)
  })

  it('has null at an end without VLAN data', () => {
    const drawn = { kind: 'link', from: 'x-a', link: link('x', null, [5]) }
    expect(drawnLineVlans(drawn)).toEqual({ source: null, target: [5], blocked: false })
  })
})

describe('vlanLanes', () => {
  it('orders by VLAN and says which end lacks one', () => {
    expect(vlanLanes(line([30, 10], [10, 20]))).toEqual([
      { id: 10, end: 'both', blocked: false },
      { id: 20, end: 'target', blocked: false },
      { id: 30, end: 'source', blocked: false },
    ])
  })

  it('does not call a VLAN missing at an end that lists none', () => {
    expect(vlanLanes(line([10, 20], null)).map((l) => l.end)).toEqual(['both', 'both'])
    expect(vlanLanes(line(null, null))).toEqual([])
  })
})

describe('buildVlanOverlay', () => {
  const map = (links, customAttributes = [], vlanNames = new Map()) => ({
    links,
    customAttributes,
    vlanNames,
  })

  it('lists each VLAN once, with its links counted and a color of its own', () => {
    const overlay = buildVlanOverlay(
      map([link('a', [20, 10], [10]), link('b', [10], null), link('c', null, null)]),
    )
    expect(overlay.vlans).toEqual([
      { id: 10, name: '', color: VLAN_COLORS[0], links: 2 },
      { id: 20, name: '', color: VLAN_COLORS[1], links: 1 },
    ])
    expect(overlay.colors.get(20)).toBe(VLAN_COLORS[1])
  })

  it('does not hand out a color the map gives to a VLAN', () => {
    const { colors } = buildVlanOverlay(
      map([link('a', [10, 20, 30], null)], attrs({ 'map.vlanColors': `30=${VLAN_COLORS[0]}` })),
    )
    expect([...colors.values()]).toEqual([VLAN_COLORS[1], VLAN_COLORS[2], VLAN_COLORS[0]])
  })

  it('leaves out hidden VLANs, by default the unremovable ones', () => {
    const ids = (attributes) =>
      buildVlanOverlay(map([link('a', [1, 10, 1002, 1005], [1, 10])], attributes)).vlans.map(
        (v) => v.id,
      )
    expect(ids()).toEqual([1, 10])
    expect(ids(attrs({ 'map.vlanHidden': '1' }))).toEqual([10, 1002, 1005])
  })

  it('drops names that only repeat the number', () => {
    const names = new Map([
      [10, 'VLAN0010'],
      [20, 'Voice'],
      [30, 'vlan 30'],
    ])
    const { vlans } = buildVlanOverlay(map([link('a', [10, 20, 30], null)], [], names))
    expect(vlans.map((v) => v.name)).toEqual(['', 'Voice', ''])
  })

  it('takes the data and voice VLAN from the map, and detects what it does not say', () => {
    const links = ['a', 'b', 'c'].map((id) => link(id, [10, 30], null))
    const names = new Map([[30, 'Voice']])
    const ports = (values) => buildVlanOverlay(map(links, attrs(values), names)).portVlans
    expect(ports({})).toMatchObject({ data: [10], voice: 30, confirmed: false })
    expect(ports({ 'map.vlanData': '20' })).toMatchObject({
      data: [20],
      voice: 30,
      confirmed: false,
    })
    expect(ports({ 'map.vlanData': '30', 'map.vlanVoice': 'none' })).toMatchObject({
      data: [30],
      voice: null,
      confirmed: true,
      detected: { data: 10, voice: 30 },
    })
    expect(ports({ 'map.vlanData': 'none' }).data).toEqual([])
    expect(buildVlanOverlay(map([link('a', [10], null)])).portVlans.data).toEqual([])
  })

  it('knows whether a visible VLAN is at one end of a link only', () => {
    const oneEnded = (...links) => buildVlanOverlay(map(links)).oneEnded
    expect(oneEnded(link('a', [10], [10]), link('b', [10, 20], [10]))).toBe(true)
    expect(oneEnded(link('a', [10], [10]), link('b', [10, 20], null))).toBe(false)
    expect(oneEnded(link('a', [10, 1002], [10]))).toBe(false)
  })
})

describe('detectPortVlans', () => {
  const settings = { hidden: [1002] }
  let next = 0
  const ports = (count, vlans) =>
    Array.from({ length: count }, () => link(`p${next++}`, vlans, null))
  const detect = (links, names = {}) =>
    detectPortVlans(
      links,
      settings,
      new Map(Object.entries(names).map(([id, name]) => [Number(id), name])),
    )

  it('takes the pair most ports carry, and voice by its name', () => {
    const links = [
      ...ports(5, [30, 10]),
      ...ports(3, [10, 20]),
      ...ports(2, [10]),
      ...ports(1, [40]),
    ]
    expect(detect(links, { 10: 'Corp_Voice' })).toEqual({
      data: 30,
      voice: 10,
      voiceBy: 'name',
      ports: 7,
      ofPorts: 11,
    })
  })

  it.each(['HQ_Voice_VLAN', 'VoIP', 'IP Phones', 'Lobby_SIP', 'Telephony', 'TEL-2'])(
    'recognizes %s as voice',
    (name) => {
      expect(detect(ports(3, [10, 20]), { 10: name })).toMatchObject({ data: 20, voice: 10 })
    },
  )

  it.each(['Hotel guests', 'Sipho desk', 'Data', ''])('does not take %j for voice', (name) => {
    expect(detect(ports(3, [10, 20]), { 10: name })).toMatchObject({ data: 10, voice: 20 })
  })

  it('without a telling name, takes the VLAN more ports carry alone as data', () => {
    const links = [...ports(4, [10, 30]), ...ports(3, [30]), ...ports(1, [10])]
    expect(detect(links)).toMatchObject({ data: 30, voice: 10, voiceBy: 'ports' })
    expect(detect(links, { 10: 'Voice A', 30: 'Voice B' })).toMatchObject({ voiceBy: 'ports' })
  })

  it('says so when it can only guess', () => {
    expect(detect(ports(3, [30, 10]))).toMatchObject({ data: 10, voice: 30, voiceBy: 'guess' })
  })

  it('without a usual pair, takes the VLANs most ports carry alone', () => {
    const links = [...ports(6, [10]), ...ports(4, [20]), ...ports(3, [30]), ...ports(2, [10, 30])]
    expect(detect(links, { 30: 'Voice' })).toMatchObject({ data: 10, voice: 30, voiceBy: 'name' })
    expect(detect(links)).toMatchObject({ data: 10, voice: null, voiceBy: null, ports: 6 })
  })

  it('between equally common pairs, takes the one whose VLANs ports also carry alone', () => {
    const links = [...ports(4, [1, 2]), ...ports(4, [2, 3]), ...ports(3, [3])]
    expect(detect(links, { 2: 'Voice' })).toMatchObject({ data: 3, voice: 2, ports: 7 })
  })

  it('takes the only VLAN named for voice where the ports show none', () => {
    const trunk = link('t', [1, 2, 50], [1, 2, 50])
    const links = [...ports(5, [1]), ...ports(1, [2, 50]), trunk]
    expect(detect(links, { 2: 'Site-VOIP' })).toMatchObject({ data: 1, voice: 2, voiceBy: 'name' })
    expect(detect(links, { 2: 'Site-VOIP', 50: 'Voice old' })).toMatchObject({ voice: null })
  })

  it('finds nothing in fewer than three ports alike', () => {
    expect(detect([...ports(2, [10, 30]), ...ports(2, [10])])).toMatchObject({
      data: null,
      voice: null,
      ports: 0,
      ofPorts: 4,
    })
  })

  it('leaves out links between switches, and hidden VLANs', () => {
    const between = ['a', 'b', 'c'].map((id) => link(id, [10, 30], [10, 30]))
    expect(detect(between)).toMatchObject({ data: null, voice: null, ofPorts: 0 })
    expect(detect(ports(3, [10, 30, 1002]))).toMatchObject({ data: 10, voice: 30 })
    expect(detect(ports(3, [1002])).ofPorts).toBe(0)
  })

  it('does not depend on the order of the links', () => {
    const links = [...ports(3, [40, 50]), ...ports(3, [10, 30])]
    expect(detect(links)).toEqual(detect([...links].reverse()))
    expect(detect(links).data).toBe(10)
  })
})

describe('vlanLineStyle', () => {
  const ON = { quietPorts: true, endMarks: true }
  const overlay = (settings = {}, data = [], voice = null) => ({
    settings: { ...DEFAULT_VLAN_SETTINGS, ...settings },
    portVlans: { data, voice },
  })

  it('has nothing for a line without VLAN data, or with hidden VLANs only', () => {
    expect(vlanLineStyle(line(null, null), overlay(), ON)).toBeNull()
    expect(vlanLineStyle(line([1002, 1003], null), overlay(), ON)).toBeNull()
  })

  it('outlines stripes, but not a single VLAN', () => {
    expect(vlanLineStyle(line([1, 2, 3], null), overlay(), ON)).toMatchObject({
      mode: 'stripes',
      outline: true,
      width: 11,
    })
    expect(vlanLineStyle(line([1], null), overlay(), ON)).toMatchObject({
      outline: false,
      width: 3,
    })
    expect(vlanLineStyle(line([1, 2], null), overlay({ outline: false }), ON).outline).toBe(false)
  })

  it('switches to chips above the set number of VLANs, never by default', () => {
    const many = Array.from({ length: 20 }, (_, i) => i + 1)
    expect(vlanLineStyle(line(many, null), overlay(), ON).mode).toBe('stripes')
    expect(vlanLineStyle(line([1, 2, 3], null), overlay({ chipsAbove: 3 }), ON).mode).toBe(
      'stripes',
    )
    expect(vlanLineStyle(line([1, 2, 3, 4], null), overlay({ chipsAbove: 3 }), ON)).toMatchObject({
      mode: 'chips',
      width: CHIP_THICKNESS,
    })
  })

  it('thins ports with only the data and voice VLAN, and only while that is on', () => {
    const thin = (l, on = true) =>
      vlanLineStyle(l, overlay({}, [10], 30), { ...ON, quietPorts: on }).stripeWidth === 2
    expect(thin(line([10, 30], null))).toBe(true)
    expect(thin(line(null, [10]))).toBe(true)
    expect(thin(line([30, 1002], null))).toBe(true)
    expect(thin(line([10, 30], null), false)).toBe(false)
    expect(thin(line([10, 20], null))).toBe(false)
    expect(thin(line([10, 20, 30], null))).toBe(false)
  })

  it('thins a port with any one of several data VLANs, not one with two of them', () => {
    const thin = (ids) =>
      vlanLineStyle(line(ids, null), overlay({}, [10, 171], 20), ON).stripeWidth === 2
    expect(thin([171, 20])).toBe(true)
    expect(thin([171])).toBe(true)
    expect(thin([10, 171])).toBe(false)
  })

  it('without end marks, a VLAN at one end only looks like any other', () => {
    const ends = (endMarks) =>
      vlanLineStyle(line([10, 20], [10]), overlay(), { ...ON, endMarks }).lanes.map((l) => l.end)
    expect(ends(true)).toEqual(['both', 'source'])
    expect(ends(false)).toEqual(['both', 'both'])
  })

  it('never thins a link between switches or a blocked one', () => {
    const thin = (l) => vlanLineStyle(l, overlay({}, [10], 30), ON).stripeWidth === 2
    expect(thin(line([10, 30], [10, 30]))).toBe(false)
    expect(thin(line([10, 30], null, true))).toBe(false)
  })

  it('thins nothing where neither VLAN is known', () => {
    expect(vlanLineStyle(line([10], null), overlay(), ON).stripeWidth).toBe(3)
  })
})

describe('vlanElementIds', () => {
  const map = { links: [link('a', [10], [20]), link('b', [30], null)] }

  it('has both ends of every link with the VLAN at either end', () => {
    expect([...vlanElementIds(map, 20)]).toEqual(['a-a', 'a-b'])
    expect([...vlanElementIds(map, 99)]).toEqual([])
    expect(vlanElementIds(map, null)).toBeNull()
  })
})

describe('linkVlanDetails', () => {
  const map = {
    elements: [
      { id: 'a-a', objectName: 'core' },
      { id: 'a-b', objectName: 'edge' },
    ],
    links: [
      link('a', [1, 1002, 1003], null, { connectorLabel1: 'Gi1', connectorLabel2: 'eth0' }),
      link('b', null, null),
    ],
  }

  it('lists what is configured at each end, hidden VLANs too', () => {
    expect(linkVlanDetails(map, 'a')).toEqual([
      { name: 'core', port: 'Gi1', vlans: '1, 1002, 1003' },
      { name: 'edge', port: 'eth0', vlans: '' },
    ])
  })

  it('names the ports where the link has no connector name', () => {
    const ports = {
      connectorLabel1: '',
      connectorLabel2: 'eth0',
      portNames1: 'Gi1',
      portNames2: 'e0',
    }
    const links = [link('a', [1], [1], ports)]
    expect(linkVlanDetails({ ...map, links }, 'a').map((end) => end.port)).toEqual(['Gi1', 'eth0'])
  })

  it('has none for a link without data, a merged group or no link', () => {
    expect(linkVlanDetails(map, 'b')).toBeNull()
    expect(linkVlanDetails(map, 'grp-a')).toBeNull()
    expect(linkVlanDetails(map, null)).toBeNull()
  })
})

describe('mapHasVlans', () => {
  it('needs one link with a VLAN at either end', () => {
    expect(mapHasVlans(null)).toBe(false)
    expect(mapHasVlans({ links: [link('a', null, null)] })).toBe(false)
    expect(mapHasVlans({ links: [link('a', null, [1])] })).toBe(true)
  })
})

describe('formatVlanList', () => {
  it('shortens runs of three or more', () => {
    expect(formatVlanList([20, 12, 11, 10, 1, 2])).toBe('1, 2, 10-12, 20')
    expect(formatVlanList(null)).toBe('')
  })
})
