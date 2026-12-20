import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'

const atm = (id, status) => ({ id, class: 'Node', name: `ATM-${id}`, status })

vi.mock('@/queries/useObjectQueries', () => ({
  useObjectSubTree: () => ({
    // "ATM Network": containers of ATMs, not the ATMs themselves, at the top.
    data: ref([
      { id: 1, class: 'Container', status: 4, children: [atm(10, 2), atm(11, 3), atm(12, 3)] },
      { id: 2, class: 'Container', status: 4, children: [atm(13, 4)] },
    ]),
    isLoading: ref(false),
    isError: ref(false),
    error: ref(null),
    refetch: vi.fn(),
  }),
}))
// A widget wide and tall enough for the side legend; jsdom measures nothing.
vi.mock('@/composables/useElementSize', () => ({
  useElementSize: () => ({ width: ref(800), height: ref(300) }),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/router', () => ({ default: { resolve: () => ({ href: '#' }) } }))
vi.mock('vue-echarts', () => ({
  default: { name: 'VChart', props: ['option'], template: '<div class="vchart-stub" />' },
}))

const StatusChartWidget = (await import('@/components/dashboards/widgets/StatusChartWidget.vue'))
  .default

function mountWidget(config) {
  return mount(StatusChartWidget, {
    props: { widget: { id: 'w1', type: 'status-chart', config: { objectId: 5, ...config } } },
  })
}

describe('StatusChartWidget', () => {
  it('counts the devices under the root in six bars, not its direct children', () => {
    const option = mountWidget({}).findComponent({ name: 'VChart' }).props('option')

    expect(option.series[0].data.map((d) => [d.name, d.value])).toEqual([
      ['Normal', 0],
      ['Warning', 0],
      ['Minor', 1],
      ['Major', 2],
      ['Critical', 1],
      ['Unknown', 0],
    ])
  })

  it('shows the value and share legend on the right, as legacy does', () => {
    const legend = mountWidget({}).findComponent({ name: 'ChartValueLegend' })

    expect(legend.props('place')).toBe('right')
    expect(legend.props('extended')).toBe(true)
    expect(legend.props('items')).toHaveLength(6)
  })

  it('has no legend with "Show legend" off', () => {
    expect(
      mountWidget({ showLegend: false }).findComponent({ name: 'ChartValueLegend' }).exists(),
    ).toBe(false)
  })

  it('draws horizontal bars top down when transposed', () => {
    const option = mountWidget({ transposed: true })
      .findComponent({ name: 'VChart' })
      .props('option')

    expect(option.yAxis).toMatchObject({ type: 'category', inverse: true })
  })
})
