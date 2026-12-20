import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import DciHistoryChart from '../DciHistoryChart.vue'
import { useChartTheme } from '@/utils/chartTheme'

// The canvas never draws under jsdom; what matters is the option handed to it.
vi.mock('vue-echarts', () => ({
  default: { name: 'VChart', props: ['option'], template: '<div class="vchart-stub" />' },
}))

function optionFor(values, unitName = 'b/s', timeWindow = null) {
  const wrapper = mount(DciHistoryChart, {
    props: { historyData: { unitName, values }, timeWindow },
  })
  return wrapper.findComponent({ name: 'VChart' }).props('option')
}

const numeric = [
  { timestamp: '2026-10-26T10:00:00Z', value: '61384' },
  { timestamp: '2026-10-26T10:01:00Z', value: '330000.5' },
  { timestamp: '2026-10-26T10:02:00Z', value: '1500.25' },
]

describe('DciHistoryChart', () => {
  it('draws at once, without an entrance animation', () => {
    const option = optionFor(numeric)

    expect(option.animation).toBe(false)
    expect(option.tooltip.axisPointer.animation).toBe(false)
  })

  it('uses the chart theme rather than the ECharts defaults', () => {
    const option = optionFor(numeric)

    expect(option.series[0].lineStyle.color).toBe(useChartTheme().seriesColor(0))
    expect(option.yAxis.axisLabel.formatter(350000)).toBe('350 K')
    expect(option.yAxis.name).toBe('b/s')
  })

  it('draws a 0/1 series as plain numbers on a step line with whole ticks', () => {
    const option = optionFor(
      [
        { timestamp: '2026-10-26T10:00:00Z', value: '0' },
        { timestamp: '2026-10-26T10:01:00Z', value: '1' },
      ],
      'errors',
    )

    expect(option.series[0].step).toBe('end')
    expect(option.yAxis.minInterval).toBe(1)
    expect(option.yAxis.axisLabel.formatter(1)).toBe('1')
    expect(option.yAxis.name).toBe('errors')
    expect(option.tooltip.formatter([{ value: [0, 0] }])).toContain('0 errors')
  })

  it('draws the newest-first history oldest first, over the whole window', () => {
    const option = optionFor([...numeric].reverse(), 'b/s', { from: 1000, to: 2000 })

    expect(option.series[0].data.map((p) => p[1])).toEqual([61384, 330000.5, 1500.25])
    expect(option.xAxis).toMatchObject({ min: 1000, max: 2000 })
  })

  it('breaks the line at a gap and shows no tooltip on the break', () => {
    const minutes = [0, 1, 2, 3, 30, 31]
    const option = optionFor(
      minutes.map((m) => ({ timestamp: Date.parse('2026-10-26T10:00:00Z') + m * 60_000, avg: m })),
    )
    const gap = option.series[0].data[4]

    expect(gap[1]).toBeNull()
    expect(option.tooltip.formatter([{ value: gap }])).toBe('')
  })
})
