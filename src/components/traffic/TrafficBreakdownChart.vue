<script setup>
/**
 * Volume per application or host, largest first: horizontal bars, or a doughnut with a legend.
 */
import { computed } from 'vue'
import { use } from 'echarts/core'
import { BarChart, PieChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import VChart from 'vue-echarts'
import { useChartTheme } from '@/utils/chartTheme'
import { escapeHtml } from '@/utils/sanitize'
import { formatBytes } from '@/utils/trafficDisplay'

use([BarChart, PieChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer])

const props = defineProps({
  /** From `breakdownItems`. */
  items: { type: Array, default: () => [] },
  /** 'bar' or 'pie' */
  type: { type: String, default: 'bar' },
  emptyMessage: { type: String, default: 'No data' },
})

const theme = useChartTheme()

const restColor = computed(() => theme.ink.value.muted)

function itemColor(item, index) {
  return item.rest ? restColor.value : theme.seriesColor(index)
}

const tooltip = computed(() => ({
  ...theme.tooltipStyle.value,
  trigger: 'item',
  formatter: (p) => `${escapeHtml(p.name)}: ${formatBytes(p.value)}`,
}))

const barOption = computed(() => {
  // Largest at the top: a category axis runs bottom-up.
  const items = [...props.items].reverse()
  const count = items.length
  return {
    animation: false,
    grid: { left: 8, right: 16, top: 8, bottom: 8, containLabel: true },
    tooltip: tooltip.value,
    xAxis: {
      type: 'value',
      ...theme.axisStyle.value,
      axisLabel: { ...theme.axisStyle.value.axisLabel, formatter: (v) => formatBytes(v) },
    },
    yAxis: {
      type: 'category',
      data: items.map((i) => i.label),
      ...theme.axisStyle.value,
      axisLabel: { ...theme.axisStyle.value.axisLabel, width: 140, overflow: 'truncate' },
      splitLine: { show: false },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 18,
        data: items.map((item, i) => ({
          value: item.value,
          name: item.label,
          itemStyle: { color: itemColor(item, count - 1 - i), borderRadius: [0, 3, 3, 0] },
        })),
      },
    ],
  }
})

const pieOption = computed(() => ({
  animation: false,
  tooltip: tooltip.value,
  // A doughnut takes few entries, so the legend wraps instead of paging.
  legend: { ...theme.legendStyle.value, bottom: 0, left: 'center', itemGap: 8 },
  series: [
    {
      type: 'pie',
      radius: ['38%', '62%'],
      center: ['50%', '36%'],
      label: { show: false },
      itemStyle: { borderColor: 'transparent' },
      data: props.items.map((item, i) => ({
        name: item.label,
        value: item.value,
        itemStyle: { color: itemColor(item, i) },
      })),
    },
  ],
}))

const option = computed(() => (props.type === 'pie' ? pieOption.value : barOption.value))

</script>

<template>
  <div class="traffic-breakdown">
    <VChart v-if="items.length" class="traffic-breakdown__chart" :option="option" autoresize />
    <p v-else class="traffic-breakdown__empty">{{ emptyMessage }}</p>
  </div>
</template>

<style scoped>
.traffic-breakdown {
  display: flex;
  min-width: 0;
  min-height: 0;
  height: 100%;
}

.traffic-breakdown__chart {
  flex: 1;
  min-width: 0;
  min-height: 0;
}

.traffic-breakdown__empty {
  margin: auto;
  font-size: 0.8125rem;
  color: var(--p-text-muted-color);
  text-align: center;
}
</style>
