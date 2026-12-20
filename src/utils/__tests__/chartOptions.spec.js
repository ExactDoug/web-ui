import { describe, it, expect } from 'vitest'
import { computed } from 'vue'
import { buildBarOption } from '@/utils/chartOptions'

/** Minimal stand-in for useChartTheme()'s snapshot. */
const theme = {
  ink: computed(() => ({ muted: '#888888', grid: '#eeeeee' })),
  seriesColor: (i) => ['#111111', '#222222'][i % 2],
  axisStyle: computed(() => ({ axisLabel: { color: '#666666', fontSize: 10, hideOverlap: true } })),
  tooltipStyle: computed(() => ({ backgroundColor: '#ffffff' })),
}

const items = [
  { name: 'CPU Usage %', value: 48 },
  { name: 'Swap Used %', value: 0, unavailable: true },
]

describe('buildBarOption', () => {
  it('gives a bar half its category, up to a cap', () => {
    const [series] = buildBarOption({ items, theme }).series

    expect(series.barCategoryGap).toBe('50%')
    expect(series.barMaxWidth).toBe(72)
  })

  it('keeps the tube its own thickness', () => {
    const [series] = buildBarOption({ items, tube: true, theme }).series

    expect(series.barCategoryGap).toBeUndefined()
    expect(series.barMaxWidth).toBe(28)
  })

  it('keeps every column label, cut to its column, once the plot is measured', () => {
    const { axisLabel } = buildBarOption({ items, theme, plotWidth: 464 }).xAxis

    // (464 - 8 - 16 - 40) / 2 - 6
    expect(axisLabel).toMatchObject({
      interval: 0,
      hideOverlap: false,
      width: 194,
      overflow: 'truncate',
    })
  })

  it('leaves the ECharts label skipping to columns too thin for a label', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ name: `DCI ${i}`, value: i }))
    const { axisLabel } = buildBarOption({ items: many, theme, plotWidth: 464 }).xAxis

    expect(axisLabel.interval).toBeUndefined()
    expect(axisLabel.hideOverlap).toBe(true)
  })

  it('leaves labels alone until the plot is measured', () => {
    expect(buildBarOption({ items, theme }).xAxis.axisLabel.width).toBeUndefined()
  })

  it('caps side labels at a share of the width', () => {
    const { axisLabel } = buildBarOption({ items, transposed: true, theme, plotWidth: 400 }).yAxis

    expect(axisLabel).toMatchObject({ width: 140, overflow: 'truncate' })
  })

  it('labels an unavailable item where its bar would be', () => {
    const [series] = buildBarOption({ items, theme }).series

    expect(series.data[0].label).toBeUndefined()
    expect(series.data[1].label).toMatchObject({
      show: true,
      position: 'top',
      formatter: 'Unavailable',
    })
    expect(
      buildBarOption({ items, transposed: true, theme }).series[0].data[1].label.position,
    ).toBe('right')
  })

  it('names an unavailable item in the tooltip instead of a zero', () => {
    const { tooltip } = buildBarOption({ items, theme, valueFormatter: (v) => `${v} %` })

    expect(tooltip.valueFormatter(48, 0)).toBe('48 %')
    expect(tooltip.valueFormatter(0, 1)).toBe('Unavailable')
  })
})
