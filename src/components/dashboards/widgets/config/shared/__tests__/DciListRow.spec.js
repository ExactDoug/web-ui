import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import PrimeVue from 'primevue/config'
import Tooltip from 'primevue/tooltip'

vi.mock('@/queries/useObjectQueries', () => ({
  useDciCurrentValues: () => ({ data: ref({ values: [] }), isLoading: ref(false) }),
}))

const DciListRow = (await import('../DciListRow.vue')).default

function mountRow(entry) {
  return mount(DciListRow, {
    props: { entry: { nodeId: 10, dciId: 1, name: '/', ...entry }, autoColor: '#3b82f6' },
    global: {
      plugins: [PrimeVue],
      directives: { tooltip: Tooltip },
      // The DCI picker needs matchMedia, which jsdom lacks.
      stubs: { Select: true },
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
