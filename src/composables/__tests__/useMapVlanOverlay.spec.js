import { describe, it, expect } from 'vitest'
import { ref } from 'vue'
import { useMapVlanOverlay } from '@/composables/useMapVlanOverlay'

const mapData = (vlans, attributes = {}) => ({
  elements: [
    { id: 'e1', objectName: 'core' },
    { id: 'e2', objectName: 'edge' },
  ],
  links: [
    {
      id: 'l1',
      from: 'e1',
      to: 'e2',
      vlans1: vlans,
      vlans2: null,
      connectorLabel1: 'Gi1',
      connectorLabel2: 'eth0',
    },
  ],
  vlanNames: new Map(),
  customAttributes: Object.entries(attributes).map(([name, value]) => ({ name, value })),
})

describe('useMapVlanOverlay', () => {
  it('is not available without VLAN data, even when switched on', () => {
    const { available, shown, overlay } = useMapVlanOverlay(mapData(null), true)
    expect([available.value, shown.value, overlay.value]).toEqual([false, false, null])
    expect(useMapVlanOverlay(null, true).available.value).toBe(false)
  })

  it('follows the map, unless the user chose', () => {
    const on = mapData([1], { 'map.vlanOverlay': '1' })
    expect(useMapVlanOverlay(mapData([1]), null).shown.value).toBe(false)
    expect(useMapVlanOverlay(on, null).shown.value).toBe(true)
    expect(useMapVlanOverlay(on, false).shown.value).toBe(false)
    expect(useMapVlanOverlay(mapData([1]), true).shown.value).toBe(true)
  })

  it('marks one-end VLANs unless the map or the user says no', () => {
    const marks = (attributes, choice) =>
      useMapVlanOverlay(mapData([1], attributes), true, choice).endMarks.value
    expect(marks({})).toBe(true)
    expect(marks({ 'map.vlanEndMarks': 'off' })).toBe(false)
    expect(marks({ 'map.vlanEndMarks': 'off' }, true)).toBe(true)
    expect(marks({}, false)).toBe(false)
  })

  it('drops the focused VLAN once the map no longer has it', () => {
    const map = ref(mapData([10, 20]))
    const { focusedVlan } = useMapVlanOverlay(map, true)
    focusedVlan.value = 20
    expect(focusedVlan.value).toBe(20)
    map.value = mapData([10])
    expect(focusedVlan.value).toBeNull()
  })

  it('describes the link under the pointer, else the one selected', () => {
    const { linkDetails, hoveredLinkId, selectLinks } = useMapVlanOverlay(mapData([10]), true)
    expect(linkDetails.value).toBeNull()
    selectLinks([{ id: 'l1' }])
    expect(linkDetails.value[0]).toEqual({ name: 'core', port: 'Gi1', vlans: '10' })
    hoveredLinkId.value = 'unknown'
    expect(linkDetails.value).toBeNull()
    hoveredLinkId.value = null
    selectLinks([{ id: 'l1' }, { id: 'l2' }])
    expect(linkDetails.value).toBeNull()
  })
})
