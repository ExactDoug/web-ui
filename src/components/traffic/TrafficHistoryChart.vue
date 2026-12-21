<script setup>
/**
 * Throughput history, from the traffic analyzer's timeseries when it keeps them, otherwise from
 * the object's DCIs (see `useTrafficHistory`).
 */
import { computed, inject, ref, watch } from 'vue'
import Select from 'primevue/select'
import { use } from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import VChart from 'vue-echarts'
import LoadingState from '@/components/common/LoadingState.vue'
import { useTrafficHistory } from '@/queries/useTrafficQueries'
import { timeAxisSplitNumber, useChartTheme } from '@/utils/chartTheme'
import { useElementSize } from '@/composables/useElementSize'
import { formatBps } from '@/utils/trafficDisplay'
import { escapeHtml } from '@/utils/sanitize'

use([LineChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer])

const props = defineProps({
  objectId: { type: Number, default: null },
  /** Node record `<point id>:<host key>`. */
  instance: { type: String, default: null },
  /** @type {import('@/queries/useTrafficQueries').TrafficHistorySeries[]} */
  series: { type: Array, default: () => [] },
  analyzerHistory: { type: Boolean, default: false },
  noDataMessage: { type: String, default: 'No history available' },
  /** Shown instead of the chart while there is nothing to chart (no record selected). */
  placeholder: { type: String, default: null },
})

const RANGES = [
  { label: 'Last hour', value: 3600 },
  { label: 'Last 24 hours', value: 86400 },
  { label: 'Last 7 days', value: 7 * 86400 },
]
const rangeSeconds = ref(RANGES[0].value)

const SOURCES = {
  analyzer: 'Source: traffic analyzer',
  dci: 'Source: collected data',
  both: 'Source: traffic analyzer and collected data',
}

const { data, isLoading, refetch } = useTrafficHistory(() => props.objectId, {
  instance: () => props.instance,
  series: () => props.series,
  rangeSeconds,
  analyzerHistory: () => props.analyzerHistory,
  enabled: () => !props.placeholder,
})

const refreshSignal = inject('viewRefreshSignal', null)
if (refreshSignal) watch(refreshSignal, () => refetch())

const theme = useChartTheme()
const plotRef = ref(null)
const { width: plotWidth } = useElementSize(plotRef)

const sourceText = computed(() => (data.value?.source ? SOURCES[data.value.source] : ''))
const hasData = computed(() => (data.value?.series?.length ?? 0) > 0)
const missing = computed(() => {
  if (!data.value || !hasData.value) return ''
  const shown = new Set(data.value.series.map((s) => s.label))
  const labels = props.series.map((s) => s.label).filter((label) => !shown.has(label))
  return labels.length ? `No history for ${labels.join(', ')}` : ''
})

const option = computed(() => {
  const history = data.value
  return {
    animation: false,
    grid: { left: 8, right: 16, top: 12, bottom: 32, containLabel: true },
    legend: { ...theme.legendStyle.value, bottom: 0 },
    tooltip: {
      ...theme.tooltipStyle.value,
      trigger: 'axis',
      formatter: (params) => {
        const time = new Date(params[0]?.value?.[0]).toLocaleString()
        const lines = params.map(
          (p) => `${p.marker}${escapeHtml(p.seriesName)}: ${formatBps(p.value?.[1])}`,
        )
        return [escapeHtml(time), ...lines].join('<br/>')
      },
    },
    xAxis: {
      type: 'time',
      min: history?.from,
      max: history?.to,
      splitNumber: timeAxisSplitNumber(plotWidth.value),
      ...theme.axisStyle.value,
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      min: 0,
      ...theme.axisStyle.value,
      axisLabel: { ...theme.axisStyle.value.axisLabel, formatter: (v) => formatBps(v) },
    },
    series: (history?.series ?? []).map((s, i) => ({
      name: s.label,
      type: 'line',
      showSymbol: false,
      lineStyle: { width: 1.5 },
      color: theme.seriesColor(i),
      data: s.points,
    })),
  }
})
</script>

<template>
  <div class="traffic-history">
    <div class="traffic-history__toolbar">
      <span v-if="!placeholder && missing" class="traffic-history__source">{{ missing }}</span>
      <span class="traffic-history__source">{{ placeholder ? '' : sourceText }}</span>
      <Select
        v-model="rangeSeconds"
        :options="RANGES"
        option-label="label"
        option-value="value"
        size="small"
        aria-label="Time range"
      />
    </div>
    <div ref="plotRef" class="traffic-history__plot">
      <p v-if="placeholder" class="traffic-history__message">{{ placeholder }}</p>
      <LoadingState v-else-if="isLoading && !data" />
      <VChart v-else-if="hasData" class="traffic-history__chart" :option="option" autoresize />
      <p v-else class="traffic-history__message">{{ noDataMessage }}</p>
    </div>
  </div>
</template>

<style scoped>
.traffic-history {
  display: flex;
  flex-direction: column;
  flex: 1;
  gap: 0.25rem;
  height: 100%;
  min-height: 0;
}

.traffic-history__toolbar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.75rem;
}

.traffic-history__source {
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
}

.traffic-history__plot {
  display: flex;
  flex: 1;
  min-height: 0;
}

.traffic-history__chart {
  flex: 1;
  min-width: 0;
}

.traffic-history__message {
  margin: auto;
  max-width: 40rem;
  font-size: 0.8125rem;
  color: var(--p-text-muted-color);
  text-align: center;
}
</style>
