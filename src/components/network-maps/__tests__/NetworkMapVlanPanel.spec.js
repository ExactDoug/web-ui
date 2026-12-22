import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import PrimeVue from 'primevue/config'
import MultiSelect from 'primevue/multiselect'
import NetworkMapPortVlansDialog from '@/components/network-maps/NetworkMapPortVlansDialog.vue'
import NetworkMapVlanPanel from '@/components/network-maps/NetworkMapVlanPanel.vue'

const toastAdd = vi.fn()
const port = {
  targets: ref([]),
  currentTargetId: ref(null),
  canReset: ref(false),
  saving: ref(false),
  save: vi.fn(),
  reset: vi.fn(),
}
vi.mock('primevue/usetoast', () => ({ useToast: () => ({ add: toastAdd }) }))
vi.mock('@/composables/useMapPortVlans', () => ({ useMapPortVlans: () => port }))

const overlay = {
  oneEnded: true,
  portVlans: {
    data: [10],
    voice: 30,
    confirmed: false,
    detected: { data: 10, voice: 30, voiceBy: 'name', ports: 5, ofPorts: 9 },
  },
  vlans: [
    { id: 10, name: 'Staff', color: '#2266dd', links: 4 },
    { id: 30, name: '', color: '#ee8833', links: 1 },
    { id: 171, name: 'Lab', color: '#22aa66', links: 3 },
  ],
  colors: new Map([
    [10, '#2266dd'],
    [30, '#ee8833'],
  ]),
}
const withPorts = (portVlans) => ({
  overlay: { ...overlay, portVlans: { ...overlay.portVlans, ...portVlans } },
})

const render = (props = {}) =>
  mount(NetworkMapVlanPanel, {
    props: { overlay, ...props },
    global: { plugins: [PrimeVue], stubs: { teleport: true, transition: false } },
  })
const dialogOpen = (w) => w.getComponent(NetworkMapPortVlansDialog).props('visible')
const button = (w, text) => w.findAll('button').find((b) => b.text() === text)

beforeEach(() => {
  vi.clearAllMocks()
  // jsdom has none, and Select asks for the orientation.
  vi.stubGlobal('matchMedia', () => ({ addEventListener() {}, removeEventListener() {} }))
  port.targets.value = [
    { id: 7, name: 'Site map', own: true },
    { id: 6, name: 'Site', own: false },
  ]
  port.currentTargetId.value = 7
  port.canReset.value = false
})

afterAll(() => vi.unstubAllGlobals())

describe('NetworkMapVlanPanel', () => {
  it('lists the VLANs with number, name and link count', () => {
    const rows = render()
      .findAll('.vlan-row')
      .map((row) => row.text().replace(/\s+/g, ' '))
    expect(rows).toEqual(['10Staff4', '301', '171Lab3'])
  })

  it('focuses a VLAN, and lets go of it on a second click or "Show all"', async () => {
    const w = render()
    expect(w.text()).not.toContain('Show all')
    await w.findAll('.vlan-row')[1].trigger('click')
    expect(w.emitted('update:focusedVlan').at(-1)).toEqual([30])

    await w.setProps({ focusedVlan: 30 })
    expect(w.findAll('.vlan-row')[1].attributes('aria-pressed')).toBe('true')
    await w.findAll('.vlan-row')[1].trigger('click')
    expect(w.emitted('update:focusedVlan').at(-1)).toEqual([null])
    await button(w, 'Show all').trigger('click')
    expect(w.emitted('update:focusedVlan')).toHaveLength(3)
  })

  it('shows what each end of a link has, or a hint', () => {
    expect(render().text()).toContain('Click a VLAN')
    const linkDetails = [
      { name: 'core', port: 'Gi1', vlans: '10, 30' },
      { name: 'pc', port: '', vlans: '' },
    ]
    const w = render({ linkDetails })
    expect(w.findAll('dt').map((d) => d.text())).toEqual(['core · Gi1', 'pc'])
    expect(w.findAll('dd').map((d) => d.text())).toEqual(['10, 30', 'No VLAN data'])
  })

  it('switches the marks of one-end VLANs, where the map has any', async () => {
    const w = render()
    expect(w.get('.vlan-panel__marks').text()).toBe('Mark one-end VLANs')
    await w.get('.vlan-panel__marks input').setValue(false)
    expect(w.emitted('update:endMarks')).toEqual([[false]])
    const none = render({ overlay: { ...overlay, oneEnded: false } })
    expect(none.find('.vlan-panel__marks').exists()).toBe(false)
  })

  it('closes', async () => {
    const w = render()
    await w.get('[aria-label="Hide VLANs"]').trigger('click')
    expect(w.emitted('close')).toHaveLength(1)
  })
})

describe('NetworkMapVlanPanel, data and voice VLAN', () => {
  const ports = (w) => w.find('.vlan-panel__ports')

  it('says which they are and whether someone confirmed them', () => {
    const detected = ports(render()).text()
    expect(detected).toContain('Detected')
    expect(detected).toContain('Data 10')
    expect(detected).toContain('Voice 30')
    expect(button(render(), 'Confirm or change…')).toBeDefined()

    const w = render(withPorts({ confirmed: true, voice: null }))
    expect(ports(w).text()).toContain('Confirmed')
    expect(ports(w).text()).not.toContain('Voice')
    expect(button(w, 'Change…')).toBeDefined()
  })

  it('switches thin lines', async () => {
    const w = render()
    await w.get('.vlan-panel__ports input[type="checkbox"]').setValue(false)
    expect(w.emitted('update:quietPorts')).toEqual([[false]])
  })

  it('has no button for a user who may not change them, and no section when there is nothing', () => {
    port.targets.value = []
    const w = render()
    expect(button(w, 'Confirm or change…')).toBeUndefined()
    expect(ports(w).text()).toContain('Data 10')
    expect(ports(render(withPorts({ data: [], voice: null }))).exists()).toBe(false)
  })

  it('confirms what was detected in one step', async () => {
    port.save.mockResolvedValue()
    const w = render()
    await button(w, 'Confirm or change…').trigger('click')
    expect(w.text()).toContain('Detected: data 10, voice 30. 5 of 9 ports')
    expect(w.text()).toContain('recognized by its name')
    await button(w, 'Save').trigger('click')
    await flushPromises()
    expect(port.save).toHaveBeenCalledWith({ targetId: 7, data: [10], voice: 30 })
    expect(dialogOpen(w)).toBe(false)
  })

  it('has a second data VLAN only for a user who asks for the field', async () => {
    port.save.mockResolvedValue()
    const w = render()
    await button(w, 'Confirm or change…').trigger('click')
    expect(w.findComponent(MultiSelect).exists()).toBe(false)
    await button(w, 'Add another data VLAN').trigger('click')
    expect(w.text()).toContain('Not recommended')

    const more = w.getComponent(MultiSelect)
    expect(more.props('options').map((o) => o.value)).toEqual([30, 171])
    await more.vm.$emit('update:modelValue', [30])
    await flushPromises()
    expect(w.text()).toContain('Choose a different VLAN')
    expect(button(w, 'Save').attributes('disabled')).toBeDefined()

    await more.vm.$emit('update:modelValue', [171])
    await flushPromises()
    await button(w, 'Save').trigger('click')
    expect(port.save).toHaveBeenCalledWith({ targetId: 7, data: [10, 171], voice: 30 })
  })

  it('shows every data VLAN that was chosen', async () => {
    const w = render(withPorts({ data: [10, 171], confirmed: true }))
    expect(ports(w).text()).toContain('Data 171')
    await button(w, 'Change…').trigger('click')
    expect(w.getComponent(MultiSelect).props('modelValue')).toEqual([171])
    expect(button(w, 'Add another data VLAN')).toBeUndefined()
  })

  it('keeps the dialog open and says why when saving fails', async () => {
    port.save.mockRejectedValue(new Error('Access denied'))
    const w = render()
    await button(w, 'Confirm or change…').trigger('click')
    await button(w, 'Save').trigger('click')
    await flushPromises()
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', detail: 'Access denied' }),
    )
    expect(dialogOpen(w)).toBe(true)
  })

  it('goes back to detection only from a saved choice', async () => {
    port.reset.mockResolvedValue()
    const w = render()
    await button(w, 'Confirm or change…').trigger('click')
    expect(button(w, 'Use detection')).toBeUndefined()
    port.canReset.value = true
    await flushPromises()
    await button(w, 'Use detection').trigger('click')
    expect(port.reset).toHaveBeenCalled()
  })
})
