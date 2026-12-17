// No ECharts legend: all items share one series, and a legend binds to series, not data points.
// The widgets render ChartValueLegend instead.

import { escapeHtml } from '@/utils/sanitize'

/**
 * @typedef {{ name: string, value: number, color?: string, unavailable?: boolean }} ChartItem
 *   `unavailable`: the server did not serve it (value 0)
 */

const UNAVAILABLE = 'Unavailable'

const GRID_LEFT = 8
const GRID_RIGHT = 16
/** Room the value axis labels take beside the plot, roughly ("1.5 K"). */
const VALUE_LABEL_BAND = 40
/** Under this, a truncated label says nothing: ECharts skips labels instead. */
const MIN_LABEL_WIDTH = 28

/**
 * Every category keeps its label, cut to its own column, where the ECharts default would drop
 * labels that collide. Side labels (transposed) get a share of the width instead.
 *
 * @param {number} count
 * @param {number} plotWidth - px, 0 when unmeasured
 * @param {boolean} transposed
 */
function categoryLabelLayout(count, plotWidth, transposed) {
  if (!plotWidth || !count) return {}
  if (transposed) return { width: Math.floor(plotWidth * 0.35), overflow: 'truncate' }
  const width = Math.floor((plotWidth - GRID_LEFT - GRID_RIGHT - VALUE_LABEL_BAND) / count) - 6
  if (width < MIN_LABEL_WIDTH) return {}
  return { interval: 0, hideOverlap: false, width, overflow: 'truncate' }
}

/**
 * @param {object} opts
 * @param {ChartItem[]} opts.items
 * @param {boolean} [opts.transposed] - horizontal bars
 * @param {boolean} [opts.tube] - thick rounded bars on a background track
 * @param {object} opts.theme - snapshot from useChartTheme()
 * @param {(value: number) => string} [opts.valueFormatter]
 * @param {number} [opts.plotWidth] - px of the chart element, 0 when unmeasured
 */
export function buildBarOption({
  items,
  transposed = false,
  tube = false,
  theme,
  valueFormatter,
  plotWidth = 0,
}) {
  const names = items.map((d) => d.name)
  const axis = theme.axisStyle.value
  const format = valueFormatter ?? ((v) => v)

  const categoryAxis = {
    type: 'category',
    data: names,
    // Legacy draws horizontal bars top down, in the legend's order.
    inverse: transposed,
    ...axis,
    axisLabel: { ...axis.axisLabel, ...categoryLabelLayout(names.length, plotWidth, transposed) },
    splitLine: { show: false },
  }
  const valueAxis = {
    type: 'value',
    ...axis,
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { ...axis.axisLabel, formatter: format },
  }

  return {
    backgroundColor: 'transparent',
    animationDuration: 200,
    tooltip: {
      trigger: 'axis',
      confine: true,
      ...theme.tooltipStyle.value,
      valueFormatter: (value, dataIndex) =>
        items[dataIndex]?.unavailable ? UNAVAILABLE : format(value),
    },
    legend: { show: false },
    grid: { left: GRID_LEFT, right: GRID_RIGHT, top: 12, bottom: 4, containLabel: true },
    xAxis: transposed ? valueAxis : categoryAxis,
    yAxis: transposed ? categoryAxis : valueAxis,
    series: [
      {
        type: 'bar',
        // Half the category, wider than a thin column, narrower than legacy's near-full width.
        ...(tube ? { barMaxWidth: 28 } : { barCategoryGap: '50%', barMaxWidth: 72 }),
        showBackground: tube,
        backgroundStyle: tube ? { color: theme.ink.value.grid, borderRadius: 14 } : undefined,
        itemStyle: {
          borderRadius: tube ? 14 : transposed ? [0, 4, 4, 0] : [4, 4, 0, 0],
        },
        data: items.map((d, i) => ({
          value: d.value,
          name: d.name,
          itemStyle: { color: d.color ?? theme.seriesColor(i) },
          // Where its bar would be, so the empty column does not read as a zero.
          ...(d.unavailable
            ? {
                label: {
                  show: true,
                  position: transposed ? 'right' : 'top',
                  formatter: UNAVAILABLE,
                  color: theme.ink.value.muted,
                  fontSize: 11,
                },
              }
            : {}),
        })),
      },
    ],
  }
}

/**
 * @param {object} opts
 * @param {ChartItem[]} opts.items
 * @param {boolean} [opts.doughnut]
 * @param {boolean} [opts.showTotal] - total in the doughnut center
 * @param {object} opts.theme - snapshot from useChartTheme()
 */
export function buildPieOption({ items, doughnut = false, showTotal = false, theme }) {
  return {
    backgroundColor: 'transparent',
    animationDuration: 200,
    tooltip: {
      trigger: 'item',
      confine: true,
      ...theme.tooltipStyle.value,
      // p.marker is ECharts' own colour-swatch HTML; p.name is caller-supplied data.
      formatter: (p) => `${p.marker}${escapeHtml(p.name)}: ${escapeHtml(p.value)} (${p.percent}%)`,
    },
    legend: { show: false },
    series: [
      {
        type: 'pie',
        radius: doughnut ? ['40%', '70%'] : '65%',
        center: ['50%', '50%'],
        itemStyle: { borderWidth: 2, borderColor: 'transparent' },
        data: items.map((d, i) => ({
          name: d.name,
          value: d.value,
          itemStyle: { color: d.color ?? theme.seriesColor(i) },
        })),
        label: { show: false },
        emphasis: { label: { show: true, fontSize: 12, fontWeight: 'bold' } },
        ...(showTotal && doughnut
          ? {
              label: {
                show: true,
                position: 'center',
                formatter: () => items.reduce((sum, d) => sum + d.value, 0).toLocaleString(),
                fontSize: 14,
                fontWeight: 'bold',
                color: theme.ink.value.text,
              },
            }
          : {}),
      },
    ],
  }
}
