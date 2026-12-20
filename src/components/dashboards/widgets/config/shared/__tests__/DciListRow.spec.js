import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, ref, toValue } from 'vue'
import PrimeVue from 'primevue/config'
import Tooltip from 'primevue/tooltip'

/** What the node's current-values summary lists */
let summaries = []
/** The table DCI's last collected value */
let lastTable = null

vi.mock('@/queries/useObjectQueries', () => ({
  useDciCurrentValues: () => ({ data: ref({ values: summaries }), isLoading: ref(false) }),
  useDciTableValue: (objectId, dciId, options) => ({
    data: computed(() => (toValue(options.enabled) ? { table: lastTable } : undefined)),
    isLoading: ref(false),
  }),
}))

const DciListRow = (await import('../DciListRow.vue')).default

function mountRow(entry) {
  return mount(DciListRow, {
    props: { entry: { nodeId: 10, dciId: 1, name: '/', ...entry }, autoColor: '#3b82f6' },
    global: {
      plugins: [PrimeVue],
      directives: { tooltip: Tooltip },
      // The DCI picker needs matchMedia, which jsdom lacks. PrimeVue declares the props on a base
      // component, which an automatic stub does not keep.
      stubs: {
        Select: { name: 'Select', props: ['modelValue', 'options', 'invalid'], template: '<i />' },
      },
    },
  })
}

const picker = (wrapper) => wrapper.findComponent({ name: 'ColorPicker' })

describe('DciListRow color', () => {
  it('shows the palette color the chart will use, marked automatic, for no color', () => {
    const wrapper = mountRow({ color: null })
    expect(picker(wrapper).props('modelValue')).toBe('3b82f6')
    expect(wrapper.find('.dci-row-color-auto').text()).toBe('Auto')
    expect(wrapper.find('[aria-label="Use automatic color"]').exists()).toBe(false)
  })

  it('shows a chosen color with a way back to automatic', async () => {
    const wrapper = mountRow({ color: '#e5a50a' })
    expect(picker(wrapper).props('modelValue')).toBe('e5a50a')
    expect(wrapper.find('.dci-row-color-auto').exists()).toBe(false)

    await wrapper.find('[aria-label="Use automatic color"]').trigger('click')
    expect(wrapper.emitted('update')).toEqual([[{ color: null }]])
  })

  it('stores a picked color with its hash', () => {
    const wrapper = mountRow({ color: null })
    picker(wrapper).vm.$emit('update:modelValue', '2ec27e')
    expect(wrapper.emitted('update')).toEqual([[{ color: '#2ec27e' }]])
  })
})

describe('DciListRow table DCIs', () => {
  const selects = (wrapper) => wrapper.findAllComponents({ name: 'Select' })

  beforeEach(() => {
    summaries = [
      { id: 1, description: 'Toner level', isTable: false },
      { id: 1557, description: 'Printed pages', isTable: true },
    ]
    lastTable = {
      columns: [
        { name: 'Name', instanceColumn: true },
        { name: 'Value', instanceColumn: false },
      ],
      data: [
        { values: [{ value: 'Total 1' }, { value: '5780' }] },
        { values: [{ value: 'Total (Black/Small)' }, { value: '1840' }] },
      ],
    }
  })

  it('offers table DCIs and stores one as a table entry with no cell yet', () => {
    const wrapper = mountRow({ dciId: null, name: '' })
    const options = selects(wrapper)[0].props('options')
    expect(options.map((o) => [o.value, o.isTable])).toEqual([
      [1, false],
      [1557, true],
    ])

    selects(wrapper)[0].vm.$emit('update:modelValue', 1557)
    expect(wrapper.emitted('update')).toEqual([
      [{ dciId: 1557, type: 2, column: '', instance: '', name: 'Printed pages' }],
    ])
  })

  it('stores a single-value DCI as a plain entry', () => {
    const wrapper = mountRow({ dciId: 1557, type: 2, column: 'Value', instance: 'Total 1' })
    selects(wrapper)[0].vm.$emit('update:modelValue', 1)
    expect(wrapper.emitted('update')).toEqual([
      [{ dciId: 1, type: 1, column: '', instance: '' }],
    ])
  })

  it('asks a table entry for its cell, offering the data columns and row instances', async () => {
    const wrapper = mountRow({ dciId: 1557, type: 2, column: '', instance: '' })
    const [, column, instance] = selects(wrapper)
    expect(column.props('options')).toEqual(['Value'])
    expect(column.props('invalid')).toBe(true)
    expect(instance.props('options')).toEqual(['Total 1', 'Total (Black/Small)'])

    column.vm.$emit('update:modelValue', 'Value')
    instance.vm.$emit('update:modelValue', 'Total 1')
    expect(wrapper.emitted('update')).toEqual([[{ column: 'Value' }], [{ instance: 'Total 1' }]])
  })

  it('shows no cell fields for a single-value DCI', () => {
    const wrapper = mountRow({ dciId: 1, type: 1 })
    expect(selects(wrapper)).toHaveLength(1)
    expect(wrapper.text()).not.toContain('Table cell')
  })
})
