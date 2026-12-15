import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, ref, toValue } from 'vue'

/** dciId -> { data, error }: what the history read of that DCI gives */
let history

vi.mock('@/queries/useObjectQueries', () => ({
  useDciHistory: (objectId, dciId) => {
    const state = computed(() => history[toValue(dciId)] ?? {})
    return {
      data: computed(() => state.value.data),
      error: computed(() => state.value.error ?? null),
      isError: computed(() => !!state.value.error),
      isLoading: ref(false),
      dataUpdatedAt: ref(Date.parse('2026-12-15T12:00:00Z')),
      refetch: vi.fn(),
    }
  },
}))
vi.mock('@/composables/useRuntimeDciList', () => ({
  useRuntimeDciList: (cfg) => ({
    dciList: computed(() => cfg.value.dciList),
    isResolving: ref(false),
    resolveError: ref(null),
  }),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
// Drill-down imports the app router, which would pull in the whole route table.
vi.mock('@/router', () => ({ default: { resolve: () => ({ href: '#' }) } }))
// The canvas never draws under jsdom; what matters is the option handed to it.
vi.mock('vue-echarts', () => ({
  default: { name: 'VChart', props: ['option'], template: '<div class="vchart-stub" />' },
}))

const LineChartWidget = (await import('@/components/dashboards/widgets/LineChartWidget.vue'))
  .default

const dciList = [
  { nodeId: 10, dciId: 1, name: 'Free Space /oradata %' },
  { nodeId: 10, dciId: 2, name: 'Free Space /net %' },
]
const readable = { data: { values: [{ timestamp: '2026-12-15T11:00:00Z', value: '17' }] } }
const invalidDci = { error: Object.assign(new Error('Invalid DCI ID'), { status: 404 }) }

function mountWidget(config = { dciList }) {
  return mount(LineChartWidget, {
    props: { widget: { id: 'w1', type: 'line-chart', config } },
    global: { stubs: { QueryErrorState: { template: '<div class="error-stub" />' } } },
  })
}

beforeEach(() => {
  history = { 1: readable, 2: invalidDci }
})

describe('LineChartWidget with a DCI it cannot read', () => {
  it('draws the others and marks that one in the legend', () => {
    const wrapper = mountWidget()
    const option = wrapper.findComponent({ name: 'VChart' }).props('option')

    expect(wrapper.find('.error-stub').exists()).toBe(false)
    expect(option.series[0].data).toHaveLength(1)
    expect(option.series[1].data).toEqual([])
    expect(option.legend.data[0]).toBe('Free Space /oradata %')
    expect(option.legend.data[1]).toMatchObject({
      name: 'Free Space /net %',
      textStyle: { fontStyle: 'italic' },
    })
    expect(option.legend.formatter('Free Space /net %')).toBe('Free Space /net % (unavailable)')
    expect(option.legend.formatter('Free Space /oradata %')).toBe('Free Space /oradata %')
  })

  it('says so under the plot when the legend is off', () => {
    const wrapper = mountWidget({ dciList, showLegend: false })

    expect(wrapper.find('.chart-note').text()).toBe('Not shown: 1 DCI the server could not read')
  })

  it('fails as a whole only when no DCI can be read', () => {
    history = { 1: invalidDci, 2: invalidDci }

    expect(mountWidget().find('.error-stub').exists()).toBe(true)
  })
})

describe('LineChartWidget Y axis', () => {
  const yAxisOf = (config) =>
    mountWidget({ dciList, ...config }).findComponent({ name: 'VChart' }).props('option').yAxis

  it('keeps 0 in an automatic range, as legacy does by default', () => {
    expect(yAxisOf({ autoScale: true }).scale).toBe(false)
  })

  it('follows the data with "Set Y base to min value"', () => {
    expect(yAxisOf({ autoScale: true, modifyYBase: true }).scale).toBe(true)
  })

  it('uses the configured bounds of a manual range', () => {
    expect(yAxisOf({ autoScale: false, minYScaleValue: 10, maxYScaleValue: 90 })).toMatchObject({
      scale: false,
      min: 10,
      max: 90,
    })
  })
})
