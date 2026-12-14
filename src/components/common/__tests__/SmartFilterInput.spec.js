import { describe, it, expect, beforeAll, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import SmartFilterInput from '../SmartFilterInput.vue'

const DEFS = [
  { key: 'id', label: 'ID', prefixChar: '#', type: 'text' },
  {
    key: 'cap',
    label: 'Capability',
    type: 'enum',
    options: ['Agent', 'DHCP Server', 'Local VNC', 'SNMP', 'VNC', 'Windows PDH'],
  },
]

let wrapper

beforeAll(() => {
  // jsdom has no scrollIntoView; the list scrolls the highlighted row into view.
  Element.prototype.scrollIntoView = () => {}
})

afterEach(() => wrapper?.unmount())

async function setup(tokens = []) {
  wrapper = mount(SmartFilterInput, {
    props: {
      filterDefs: DEFS,
      modelValue: { text: '', tokens },
      'onUpdate:modelValue': (value) => wrapper.setProps({ modelValue: value }),
    },
    attachTo: document.body,
  })
  const input = wrapper.find('input')
  input.element.focus()
  await input.trigger('focus')
  return input
}

async function type(input, value) {
  await input.setValue(value)
  await nextTick()
}

async function press(input, key) {
  await input.trigger('keydown', { key })
  await nextTick()
}

const rows = () => wrapper.findAll('.filter-suggestion').map((row) => row.text())
const highlighted = () => wrapper.find('.filter-suggestion.is-highlighted')
const tokens = () => wrapper.props('modelValue').tokens
const marker = (input) => input.attributes('data-filter-input')

describe('SmartFilterInput - picking a value', () => {
  it('walks every option of a key with the arrows', async () => {
    const input = await setup()
    await type(input, 'cap:')
    expect(rows()).toHaveLength(6)
    expect(highlighted().exists()).toBe(false)

    await press(input, 'ArrowDown')
    await press(input, 'ArrowDown')
    await press(input, 'Enter')

    expect(tokens()).toEqual([{ key: 'cap', value: 'DHCP Server' }])
  })

  it('lists an exact match first, then prefixes, then the rest', async () => {
    const input = await setup()
    await type(input, 'cap:vnc')
    expect(rows()).toEqual(['VNC', 'Local VNC'])
  })

  it('takes the top match on Enter once something is typed', async () => {
    const input = await setup()
    await type(input, 'cap:dh')
    expect(highlighted().text()).toBe('DHCP Server')

    await press(input, 'Enter')

    expect(tokens()).toEqual([{ key: 'cap', value: 'DHCP Server' }])
  })

  it('keeps a typed value as it is when nothing in the list matches', async () => {
    const input = await setup()
    await type(input, 'cap:teapot')
    await press(input, 'Enter')
    expect(tokens()).toEqual([{ key: 'cap', value: 'teapot' }])
  })

  it('does not preselect a key: the same text filters by name', async () => {
    const input = await setup()
    await type(input, 'ca')
    expect(rows()).toEqual(['Capability:'])
    expect(highlighted().exists()).toBe(false)
  })
})

describe('SmartFilterInput - after a chip is added', () => {
  it('closes the list and keeps focus', async () => {
    const input = await setup()
    await type(input, 'cap:dh')
    await press(input, 'Enter')

    expect(rows()).toEqual([])
    expect(document.activeElement).toBe(input.element)
  })

  it('opens the list again on ArrowDown', async () => {
    const input = await setup()
    await type(input, 'cap:dh')
    await press(input, 'Enter')

    await press(input, 'ArrowDown')

    expect(rows()).toContain('Capability:')
  })

  it('opens the list again as the next filter is typed', async () => {
    const input = await setup()
    await type(input, 'cap:dh')
    await press(input, 'Enter')

    await type(input, 'cap:')

    expect(rows()).toHaveLength(6)
  })
})

describe('SmartFilterInput - Escape', () => {
  it('cancels a value being typed first', async () => {
    const input = await setup()
    await type(input, 'cap:dh')
    expect(marker(input)).toBe('active')

    await press(input, 'Escape')

    expect(wrapper.find('.filter-pending-key').exists()).toBe(false)
    expect(tokens()).toEqual([])
  })

  it('closes the list over chips without removing them, then lets the field go', async () => {
    const input = await setup([{ key: 'cap', value: 'Agent' }])
    expect(rows().length).toBeGreaterThan(0)
    expect(marker(input)).toBe('active')

    await press(input, 'Escape')

    expect(rows()).toEqual([])
    expect(tokens()).toEqual([{ key: 'cap', value: 'Agent' }])
    // Nothing left to undo here: the next Escape is the shortcut's, which leaves the field.
    expect(marker(input)).toBe('')
  })

  it('clears typed text but keeps the chips', async () => {
    const input = await setup([{ key: 'cap', value: 'Agent' }])
    await type(input, 'web')
    expect(rows()).toEqual([])

    await press(input, 'Escape')

    expect(input.element.value).toBe('')
    expect(wrapper.props('modelValue').text).toBe('')
    expect(tokens()).toEqual([{ key: 'cap', value: 'Agent' }])
  })

  it('leaves an empty field in one press, open list or not', async () => {
    const input = await setup()
    expect(rows().length).toBeGreaterThan(0)
    expect(marker(input)).toBe('')
  })
})
