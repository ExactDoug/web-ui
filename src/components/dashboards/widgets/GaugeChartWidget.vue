<script setup>
import { computed } from 'vue'
import { use } from 'echarts/core'
import { GaugeChart } from 'echarts/charts'
import { TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import VChart from 'vue-echarts'
import QueryErrorState from '@/components/common/QueryErrorState.vue'
import BarGauge from './gauge/BarGauge.vue'
import CircularGauge from './gauge/CircularGauge.vue'
import { useChartTheme } from '@/utils/chartTheme'
import {
  GAUGE_COLOR_MODE,
  GAUGE_TYPE,
  gaugeFillSegments,
  gaugeItemColor,
  gaugeRange,
  zoneBands,
} from '@/utils/gaugeDisplay'
import { useWidgetDrillDown } from '@/composables/useWidgetDrillDown'
import { useGaugeItems } from '@/composables/useGaugeItems'

use([GaugeChart, TooltipComponent, CanvasRenderer])

const props = defineProps({
  widget: { type: Object, required: true },
})

const cfg = computed(() => props.widget.config ?? {})

const theme = useChartTheme()
const { hasDrillDown, drillDownBindings } = useWidgetDrillDown(cfg)

// One component for the DCI gauge and the scripted gauge; everything works off `items`.
const { isScripted, items, isLoading, hasError, firstError, isConfigured, retryFailed } =
  useGaugeItems(cfg, () => props.widget.type, theme)

const unconfiguredMessage = computed(() => {
  if (!isScripted.value) return 'No DCIs configured'
  return cfg.value.script ? 'Save the dashboard to run the script' : 'No script configured'
})

const hasNoData = computed(() => isScripted.value && items.value.length === 0)

const gaugeType = computed(() => cfg.value.gaugeType ?? GAUGE_TYPE.DIAL)
const vertical = computed(() => cfg.value.vertical === true)
const showName = computed(() => cfg.value.showLegend !== false)

const range = computed(() => gaugeRange(cfg.value))

// DCI items carry mapped or formatted text; scripted numbers and DCIs without a value keep two
// decimals.
const valueText = (item) =>
  item.unavailable
    ? 'Unavailable'
    : (item.displayValue ??
      `${Math.round(item.value * 100) / 100}${item.unitName ? ' ' + item.unitName : ''}`)

// An unavailable item has no color (muted text) and nothing filled.
const cells = computed(() =>
  items.value.map((item) => ({
    name: item.name,
    text: valueText(item),
    color: item.unavailable ? null : gaugeItemColor(item, cfg.value, range.value),
    segments: item.unavailable ? [] : gaugeFillSegments(item, cfg.value, range.value),
  })),
)

// Legacy paints the whole scale in one color outside zone mode; gaps between zones stay plain.
function dialAxisStops(item) {
  if ((cfg.value.colorMode ?? GAUGE_COLOR_MODE.ZONE) !== GAUGE_COLOR_MODE.ZONE) {
    return [[1, gaugeItemColor(item, cfg.value, range.value)]]
  }
  const plain = theme.ink.value.grid
  const stops = []
  let reached = 0
  for (const band of zoneBands(cfg.value, range.value)) {
    if (band.from > reached) stops.push([band.from, plain])
    stops.push([band.to, band.color])
    reached = band.to
  }
  if (reached < 1) stops.push([1, plain])
  return stops
}

function gaugeOptionFor(item) {
  return {
    backgroundColor: 'transparent',
    animation: false,
    series: [
      {
        type: 'gauge',
        min: range.value.min,
        max: range.value.max,
        startAngle: 210,
        endAngle: -30,
        axisLine: { lineStyle: { width: 10, color: dialAxisStops(item) } },
        pointer: { width: 4, itemStyle: { color: theme.ink.value.text } },
        axisTick: { show: false },
        splitLine: { length: 8, lineStyle: { color: 'auto', width: 1 } },
        axisLabel: { fontSize: 9, color: theme.ink.value.muted, distance: 12 },
        title: {
          show: showName.value,
          fontSize: 11,
          color: theme.ink.value.text,
          offsetCenter: [0, '75%'],
        },
        detail: {
          fontSize: 16,
          fontWeight: 'bold',
          color: theme.ink.value.text,
          formatter: () => valueText(item),
          offsetCenter: [0, '45%'],
        },
        data: [{ value: item.value, name: item.name }],
      },
    ],
  }
}

// Legacy never wraps: one row of gauges, or one column when vertical.
const gridStyle = computed(() => {
  const tracks = `repeat(${Math.max(1, items.value.length)}, minmax(0, 1fr))`
  return vertical.value ? { gridTemplateRows: tracks } : { gridTemplateColumns: tracks }
})
</script>

<template>
  <div class="gauge-widget">
    <div v-if="isLoading" class="chart-state">
      <i class="pi pi-spin pi-spinner" />
      <span>Loading…</span>
    </div>
    <div v-else-if="hasError" class="chart-state chart-state--error">
      <QueryErrorState
        :error="firstError"
        :message="isScripted ? 'Script execution failed' : 'Failed to load DCI data'"
        @retry="retryFailed"
      />
    </div>
    <div v-else-if="!isConfigured" class="chart-state">
      <i class="pi pi-gauge" />
      <span>{{ unconfiguredMessage }}</span>
    </div>
    <div v-else-if="hasNoData" class="chart-state">
      <i class="pi pi-gauge" />
      <span>No data returned</span>
    </div>
    <BarGauge
      v-else-if="gaugeType === GAUGE_TYPE.BAR"
      :class="{ 'gauge-clickable': hasDrillDown }"
      :cells="cells"
      :range="range"
      :vertical="vertical"
      :show-name="showName"
      v-bind="drillDownBindings"
    />
    <div
      v-else
      class="gauge-grid"
      :class="{ 'gauge-clickable': hasDrillDown }"
      :style="gridStyle"
      v-bind="drillDownBindings"
    >
      <template v-if="gaugeType === GAUGE_TYPE.DIAL">
        <VChart
          v-for="(item, i) in items"
          :key="i"
          class="gauge-cell"
          :option="gaugeOptionFor(item)"
          autoresize
        />
      </template>

      <template v-else-if="gaugeType === GAUGE_TYPE.CIRCULAR">
        <CircularGauge
          v-for="(cell, i) in cells"
          :key="i"
          :cell="cell"
          :show-name="showName"
          :name-inside="cfg.legendInside === true"
        />
      </template>

      <template v-else>
        <div v-for="(cell, i) in cells" :key="i" class="text-gauge">
          <span class="text-gauge-value" :style="cell.color ? { color: cell.color } : null">
            {{ cell.text }}
          </span>
          <span v-if="showName" class="text-gauge-name">{{ cell.name }}</span>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.gauge-widget {
  display: flex;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.gauge-grid {
  flex: 1;
  display: grid;
  align-items: stretch;
  gap: 0.25rem;
  min-width: 0;
  min-height: 0;
}

.gauge-clickable {
  cursor: pointer;
}

.gauge-cell {
  width: 100%;
  height: 100%;
  min-height: 0;
}

.text-gauge {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  padding: 0.5rem;
}

.text-gauge-value {
  font-size: 1.5rem;
  font-weight: 700;
  line-height: 1;
  color: var(--p-text-muted-color);
}

.text-gauge-name {
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
  text-align: center;
}

.chart-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  width: 100%;
  height: 100%;
  color: var(--p-text-muted-color);
  font-size: 0.8125rem;
}

.chart-state i {
  font-size: 1.5rem;
  opacity: 0.5;
}

.chart-state--error {
  color: var(--p-red-400, #f87171);
}
</style>
