import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { getStatusHexColor } from '@/utils/objectUtils'

let items

vi.mock('@/composables/useGaugeItems', () => ({
  useGaugeItems: () => ({
    isScripted: ref(false),
    items: computed(() => items.value),
    isLoading: ref(false),
    hasError: ref(false),
    firstError: ref(null),
    isConfigured: ref(true),
    retryFailed: vi.fn(),
  }),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
// Drill-down imports the app router, which would pull in the whole route table.
vi.mock('@/router', () => ({ default: { resolve: () => ({ href: '#' }) } }))
vi.mock('vue-echarts', () => ({
  default: { name: 'VChart', props: ['option'], template: '<div class="vchart-stub" />' },
}))

const GaugeChartWidget = (await import('@/components/dashboards/widgets/GaugeChartWidget.vue'))
  .default

// "Current File System Usage" and "Memory" as the server stores them.
const STORAGE = {
  gaugeType: 3,
  vertical: false,
  colorMode: 0,
  minValue: 0,
  maxValue: 100,
  leftRedZone: 0,
  leftYellowZone: 0,
  rightYellowZone: 70,
  rightRedZone: 90,
}
const MEMORY = {
  ...STORAGE,
  gaugeType: 1,
  vertical: true,
  colorMode: 3,
  leftRedZone: 10,
  leftYellowZone: 20,
}

const item = (name, value, extra = {}) => ({
  name,
  value,
  displayValue: String(value),
  color: '#123456',
  ...extra,
})

function mountWidget(config) {
  return mount(GaugeChartWidget, {
    props: { widget: { id: 'w1', type: 'gauge-chart', config } },
  })
}

beforeEach(() => {
  items = ref([])
})

describe('GaugeChartWidget', () => {
  it('draws a circular gauge as a ring filled with the zones the value passes', () => {
    items.value = [item('/', 89.78), item('/home', 36.23)]
    const wrapper = mountWidget(STORAGE)

    const rings = wrapper.findAll('.circular-gauge')
    expect(rings).toHaveLength(2)
    expect(wrapper.find('.text-gauge').exists()).toBe(false)

    const fills = rings[0].findAll('.circular-gauge-fill')
    expect(fills.map((f) => f.attributes('stroke'))).toEqual([
      getStatusHexColor(0),
      getStatusHexColor(1),
    ])
    expect(rings[0].find('.circular-gauge-value').text()).toBe('89.78')
    expect(rings[0].find('.circular-gauge-name').text()).toBe('/')
  })

  it('puts the name inside the ring when the legend is inside', () => {
    items.value = [item('/home', 36.23)]
    const wrapper = mountWidget({ ...STORAGE, legendInside: true })
    expect(wrapper.find('.circular-gauge-inside-name').text()).toBe('/home')
    expect(wrapper.find('.circular-gauge-name').exists()).toBe(false)
  })

  it('stacks vertical bars under one shared scale, in each data source color', () => {
    items.value = [
      item('available physical memory', 36.35, { color: '#2ec27e' }),
      item('used swap space', 0.6, { color: '#e5a50a' }),
    ]
    const wrapper = mountWidget(MEMORY)

    const rows = wrapper.findAll('.bar-stack-row')
    expect(rows).toHaveLength(2)
    expect(wrapper.findAll('.gauge-ruler')).toHaveLength(1)
    expect(wrapper.find('.gauge-ruler').text()).toContain('100')

    const fill = rows[0].find('.bar-gauge-fill')
    expect(fill.attributes('style')).toContain('width: 36.35%')
    // Zone colors would paint 0.6 red: it is under the left red zone.
    expect(rows[1].find('.bar-gauge-value').attributes('style')).toContain('rgb(229, 165, 10)')
  })

  it('stands bars side by side when not vertical, as legacy does', () => {
    items.value = [item('a', 50), item('b', 75)]
    const wrapper = mountWidget({ ...STORAGE, gaugeType: 1 })
    expect(wrapper.find('.bar-stack').exists()).toBe(false)
    expect(wrapper.findAll('.bar-gauge-track--upright')).toHaveLength(2)
    expect(wrapper.find('.gauge-ruler--vertical').exists()).toBe(true)
  })

  it('lays gauges out in one row, or one column when vertical, without wrapping', () => {
    items.value = ['a', 'b', 'c', 'd', 'e'].map((n) => item(n, 10))
    const row = mountWidget({ ...STORAGE, gaugeType: 2 }).find('.gauge-grid')
    expect(row.attributes('style')).toContain('grid-template-columns: repeat(5, minmax(0, 1fr))')

    const column = mountWidget({ ...STORAGE, gaugeType: 2, vertical: true }).find('.gauge-grid')
    expect(column.attributes('style')).toContain('grid-template-rows: repeat(5, minmax(0, 1fr))')
  })

  it('hides the names when the legend is off', () => {
    items.value = [item('/', 12)]
    const wrapper = mountWidget({ ...STORAGE, gaugeType: 2, showLegend: false })
    expect(wrapper.find('.text-gauge-value').text()).toBe('12')
    expect(wrapper.find('.text-gauge-name').exists()).toBe(false)
  })

  it('colors by the active threshold in threshold mode', () => {
    items.value = [item('/', 12, { thresholdSeverity: 3 })]
    const wrapper = mountWidget({ ...STORAGE, gaugeType: 3, colorMode: 2 })
    expect(wrapper.find('.circular-gauge-fill').attributes('stroke')).toBe(getStatusHexColor(3))
  })

  it('fills nothing for an unavailable value', () => {
    items.value = [item('/', 0, { unavailable: true })]
    const wrapper = mountWidget(STORAGE)
    expect(wrapper.find('.circular-gauge-fill').exists()).toBe(false)
    expect(wrapper.find('.circular-gauge-value').text()).toBe('Unavailable')
  })

  describe('dial', () => {
    const dialOptions = (wrapper) =>
      wrapper.findAllComponents({ name: 'VChart' }).map((c) => c.props('option'))

    it('fills each dial in the zone colour at its value, the zones as a band outside', () => {
      items.value = [item('CPU %', 2.15), item('Root FS used %', 89.82)]
      const [cpu, rootFs] = dialOptions(mountWidget({ ...STORAGE, gaugeType: 0 }))

      expect(cpu.series).toHaveLength(2)
      expect(cpu.series[1].progress.itemStyle.color).toBe(getStatusHexColor(0))
      expect(rootFs.series[1].progress.itemStyle.color).toBe(getStatusHexColor(1))
      expect(rootFs.series[0].axisLine.lineStyle.color.map(([, c]) => c)).toContain(
        getStatusHexColor(4),
      )
      expect(rootFs.series[1].data).toEqual([{ value: 89.82, name: 'Root FS used %' }])
    })

    it('draws no zone band outside zone mode, filling in the chosen colour', () => {
      items.value = [item('/', 40)]
      const [dial] = dialOptions(
        mountWidget({ ...STORAGE, gaugeType: 0, colorMode: 1, customColor: '#2563eb' }),
      )
      expect(dial.series).toHaveLength(1)
      expect(dial.series[0].progress.itemStyle.color).toBe('#2563eb')
    })

    it('shows no arrow or fill for an unavailable value, and no name with the legend off', () => {
      items.value = [item('/', 0, { unavailable: true })]
      const [dial] = dialOptions(mountWidget({ ...STORAGE, gaugeType: 0, showLegend: false }))
      const track = dial.series.at(-1)
      expect(track.pointer.show).toBe(false)
      expect(track.progress.show).toBe(false)
      expect(track.detail.formatter()).toBe('Unavailable')
      expect(track.title.show).toBe(false)
    })
  })
})
