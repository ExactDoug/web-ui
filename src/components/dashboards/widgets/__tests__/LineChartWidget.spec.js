import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, ref, toValue } from 'vue'

/** dciId -> { data, error }: what the history read of that DCI gives */
let history
/** dciId -> { column, instance } the widget asked for */
let cells
/** dciId -> whether the widget reads its history at all */
let reads

vi.mock('@/queries/useObjectQueries', () => ({
  useDciHistory: (objectId, dciId, options) => {
    const state = computed(() => {
      const id = toValue(dciId)
      if (id) cells[id] = { column: toValue(options.column), instance: toValue(options.instance) }
      if (id) reads[id] = toValue(options.enabled) !== false
      return reads[id] ? (history[id] ?? {}) : {}
    })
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
  cells = {}
  reads = {}
})

describe('LineChartWidget with a table DCI entry', () => {
  const tableEntry = {
    nodeId: 10,
    dciId: 3,
    name: 'C: free',
    type: 2,
    column: 'FREE',
    instance: 'C:',
  }

  it('plots the history of its cell', () => {
    history = { 1: readable, 3: readable }
    const wrapper = mountWidget({ dciList: [dciList[0], tableEntry] })
    const option = wrapper.findComponent({ name: 'VChart' }).props('option')

    expect(cells[3]).toEqual({ column: 'FREE', instance: 'C:' })
    expect(cells[1]).toEqual({ column: undefined, instance: undefined })
    expect(option.series.map((s) => s.name)).toEqual(['Free Space /oradata %', 'C: free'])
    expect(option.series[1].data).toHaveLength(1)
    expect(wrapper.find('.chart-note').exists()).toBe(false)
  })

  // A server before netxms e18a463d85 answers "only for single-value DCIs".
  const refused = { error: Object.assign(new Error('Only single-value DCIs'), { status: 400 }) }

  it('says the server is too old when it refuses every table series', () => {
    history = { 3: refused }
    const wrapper = mountWidget({ dciList: [tableEntry] })

    expect(wrapper.find('.error-stub').exists()).toBe(false)
    expect(wrapper.text()).toContain('Needs a newer server version')
  })

  it('draws the rest and names the refused table series under the plot', () => {
    history = { 1: readable, 3: refused }
    const wrapper = mountWidget({ dciList: [dciList[0], tableEntry], showLegend: false })

    expect(wrapper.findAll('.chart-note').map((n) => n.text())).toEqual([
      'Not shown: 1 table DCI column (needs a newer server version)',
    ])
  })

  // As legacy saves a table DCI added to a chart before its "Table Cell" is filled in; a server
  // with table history refuses it for want of a column, which is no sign of an old server.
  const noCell = { ...tableEntry, dciId: 4, name: 'Printed pages', column: '', instance: '' }

  it('does not read an entry with no column and says what is missing', () => {
    history = { 4: refused }
    const wrapper = mountWidget({ dciList: [noCell] })

    expect(reads[4]).toBe(false)
    expect(wrapper.text()).toContain('No table cell chosen')
    expect(wrapper.text()).not.toContain('Needs a newer server version')
    expect(wrapper.find('.error-stub').exists()).toBe(false)
  })

  it('draws the rest and marks the entry with no column', () => {
    const wrapper = mountWidget({ dciList: [dciList[0], noCell] })
    const option = wrapper.findComponent({ name: 'VChart' }).props('option')

    expect(reads).toEqual({ 1: true, 4: false })
    expect(option.legend.formatter('Printed pages')).toBe('Printed pages (unavailable)')
    expect(wrapper.findAll('.chart-note').map((n) => n.text())).toEqual([
      'Not shown: a table DCI with no data column chosen',
    ])
  })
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
