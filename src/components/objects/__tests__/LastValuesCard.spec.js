import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, ref, toValue } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { adaptDciValue } from '@/api/objectAdapters'

const values = ref([])
const queryArgs = vi.hoisted(() => [])

vi.mock('@/queries/useObjectQueries', () => ({
  useDciCurrentValues: (objectId, options) => {
    queryArgs.push({ objectId, options })
    return {
      data: computed(() => (toValue(options.enabled) ? { values: values.value } : undefined)),
      refetch: vi.fn(),
    }
  },
}))
vi.mock('@/queries/useMappingTableQueries', () => ({
  useDciValueMapping: () => ({ mappedValue: () => null }),
}))

const LastValuesCard = (await import('@/components/objects/LastValuesCard.vue')).default

const NODE = { id: 330, name: 'ilo-esx1', class: 'Node' }

function dci(id, description, overrides = {}) {
  return adaptDciValue({
    id,
    description,
    flags: 0x800,
    type: 'item',
    dataType: 'string',
    status: 'active',
    value: `value ${id}`,
    noValue: false,
    errorCount: 0,
    timestamp: '2026-12-14T14:44:46.857Z',
    ...overrides,
  })
}

function mountCard(object = NODE) {
  return mount(LastValuesCard, {
    props: { object },
    global: {
      directives: { tooltip: {} },
      stubs: {
        InfoCard: {
          props: ['title', 'summary'],
          template: '<section :data-summary="summary"><slot /></section>',
        },
      },
    },
  })
}

const names = (wrapper) => wrapper.findAll('.last-value dt').map((dt) => dt.text())

beforeEach(() => {
  setActivePinia(createPinia())
  values.value = []
  queryArgs.length = 0
})

describe('LastValuesCard', () => {
  it('lists the values marked for the overview, by description, with a count', () => {
    values.value = [
      dci(1, 'Serial Number'),
      dci(2, 'Product Name'),
      dci(3, 'Not marked', { flags: 0 }),
    ]
    const wrapper = mountCard()

    expect(names(wrapper)).toEqual(['Product Name', 'Serial Number'])
    expect(wrapper.find('.last-value dd').text()).toBe('value 2')
    expect(wrapper.find('section').attributes('data-summary')).toBe('2 values')
  })

  it('renders nothing when no value is marked', () => {
    values.value = [dci(1, 'Not marked', { flags: 0 })]
    expect(mountCard().find('section').exists()).toBe(false)
  })

  it('asks nothing for an object that collects no data', () => {
    values.value = [dci(1, 'Product Name')]
    const wrapper = mountCard({ id: 2, name: 'Infrastructure Services', class: 'ServiceRoot' })

    expect(toValue(queryArgs[0].options.enabled)).toBe(false)
    expect(wrapper.find('section').exists()).toBe(false)
  })

  it('re-reads every 30 seconds, as the legacy overview does', () => {
    mountCard()
    expect(queryArgs[0].options.refetchInterval).toBe(30_000)
  })

  it('marks a collection error in place of the value', () => {
    values.value = [dci(1, 'Power', { errorCount: 2, lastCollectionError: 'COMM_ERROR' })]
    const value = mountCard().find('.last-value dd')

    expect(value.text()).toBe('<< COMM ERROR >>')
    expect(value.classes()).toContain('last-value-value--error')
  })

  it('shows the first 24 and offers the rest', async () => {
    values.value = Array.from({ length: 30 }, (_, i) =>
      dci(i + 1, `Metric ${String(i + 1).padStart(2, '0')}`),
    )
    const wrapper = mountCard()
    expect(names(wrapper)).toHaveLength(24)

    const toggle = wrapper.find('.last-values-toggle')
    expect(toggle.text()).toBe('Show all (30)')
    await toggle.trigger('click')
    expect(names(wrapper)).toHaveLength(30)
    expect(toggle.text()).toBe('Show fewer')
  })

  it('offers no toggle for a short list', () => {
    values.value = [dci(1, 'Product Name')]
    expect(mountCard().find('.last-values-toggle').exists()).toBe(false)
  })
})
