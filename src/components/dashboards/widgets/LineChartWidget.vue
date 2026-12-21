<script setup>
import { computed, ref } from 'vue'
import { use } from 'echarts/core'
import { LineChart } from 'echarts/charts'
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import VChart from 'vue-echarts'
import QueryErrorState from '@/components/common/QueryErrorState.vue'
import ChartStatsLegend from '@/components/common/ChartStatsLegend.vue'
import WheelZoomGate from '@/components/common/WheelZoomGate.vue'
import { escapeHtml } from '@/utils/sanitize'
import { useDciHistory } from '@/queries/useObjectQueries'
import { useChartTheme, formatWithMultiplier, timeAxisSplitNumber } from '@/utils/chartTheme'
import { withGapBreaks } from '@/utils/chartGaps'
import { historyPoints } from '@/utils/dciChartOptions'
import { resolveLegendLayout, isSidePlacement, UNAVAILABLE_HINT } from '@/utils/chartLegendLayout'
import { useElementSize } from '@/composables/useElementSize'
import { useWidgetDrillDown } from '@/composables/useWidgetDrillDown'
import { useWidgetActive } from '@/composables/useWidgetActive'
import { useRuntimeDciList } from '@/composables/useRuntimeDciList'
import { formatDateTime } from '@/utils/timeFormat'

use([
  LineChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  CanvasRenderer,
])

const props = defineProps({
  widget: { type: Object, required: true },
})

const cfg = computed(() => props.widget.config ?? {})
// Template entries expanded for the dashboard's context object; concrete ones pass through.
const { dciList, isResolving, resolveError } = useRuntimeDciList(cfg)

// ChartDciConfig type 2: a table DCI entry, plotting the history of one cell.
const TABLE_ENTRY = 2
// Legacy saves a table DCI added to a chart with an empty column until its "Table Cell" is
// filled in. The history route refuses a table DCI without one, so such an entry is not read.
const lacksCell = (dci) => dci?.type === TABLE_ENTRY && !dci.column

const theme = useChartTheme()
const { hasDrillDown, drillDownBindings } = useWidgetDrillDown(cfg)

// Legacy timeUnits: 0 minutes, 1 hours, 2 days
const TIME_UNIT_SECONDS = { 0: 60, 1: 3600, 2: 86400 }
const timeRangeSeconds = computed(
  () => (cfg.value.timeRange || 1) * (TIME_UNIT_SECONDS[cfg.value.timeUnits] ?? 3600),
)

// Hooks cannot be called conditionally: fixed query slots, extras gated with `enabled`.
const MAX_DCIS = 8

// Always true outside a dashboard. With a history query per DCI, an off-screen refresh costs
// the most here.
const active = useWidgetActive()

const queries = Array.from({ length: MAX_DCIS }, (_, i) => {
  const nodeId = computed(() => dciList.value[i]?.nodeId ?? null)
  const dciId = computed(() => dciList.value[i]?.dciId ?? null)
  const cell = computed(() => (dciList.value[i]?.type === TABLE_ENTRY ? dciList.value[i] : null))
  return useDciHistory(nodeId, dciId, {
    enabled: computed(
      () =>
        active.value &&
        i < dciList.value.length &&
        !!nodeId.value &&
        !!dciId.value &&
        !lacksCell(dciList.value[i]),
    ),
    timeRangeSeconds,
    column: computed(() => cell.value?.column),
    instance: computed(() => cell.value?.instance),
    refetchInterval: (props.widget.config?.refreshRate ?? 30) * 1000,
  })
})

// Oldest first: the legend's "Curr" is the last point.
const seriesPoints = computed(() =>
  dciList.value
    .slice(0, MAX_DCIS)
    .map((dci, i) => historyPoints(queries[i]?.data?.value?.values, dci.invertValues === true)),
)

// The window the queries asked for ends when their data arrived, so the axis spans the whole
// configured range even when the DCI has samples for only part of it.
const windowEnd = computed(
  () =>
    Math.max(
      0,
      ...queries.map((q, i) => (i < dciList.value.length ? q.dataUpdatedAt.value || 0 : 0)),
    ) || Date.now(),
)

const isLoading = computed(
  () => isResolving.value || queries.some((q, i) => i < dciList.value.length && q.isLoading.value),
)
// A series whose history cannot be read (a deleted DCI answers 404) is left out and marked in
// the legend, as legacy draws the rest under its error banner. Once read, a failed refresh keeps
// the last data.
const unavailable = computed(() =>
  dciList.value
    .slice(0, MAX_DCIS)
    .map((_, i) => queries[i].isError.value && !queries[i].data.value),
)
const missingCell = computed(() => dciList.value.slice(0, MAX_DCIS).map(lacksCell))
const missingCellCount = computed(() => missingCell.value.filter(Boolean).length)
const allMissingCell = computed(
  () => missingCellCount.value > 0 && missingCell.value.every(Boolean),
)
const missingCellLabel = computed(() =>
  missingCellCount.value === 1 ? 'a table DCI' : `${missingCellCount.value} table DCIs`,
)
// Left out of the plot and marked in the legend.
const notDrawn = computed(() =>
  unavailable.value.map((failed, i) => failed || missingCell.value[i]),
)
// A server before netxms e18a463d85 refuses table DCIs on the history route with a 400 (a newer
// one answers an unknown cell with no values).
const tableUnsupported = computed(() =>
  unavailable.value.map(
    (failed, i) =>
      failed &&
      dciList.value[i].type === TABLE_ENTRY &&
      queries[i].error.value?.status === 400,
  ),
)
const tableUnsupportedCount = computed(() => tableUnsupported.value.filter(Boolean).length)
const allTableUnsupported = computed(
  () => tableUnsupportedCount.value > 0 && tableUnsupported.value.every(Boolean),
)
const hasError = computed(
  () =>
    !!resolveError.value ||
    (unavailable.value.length > 0 &&
      unavailable.value.every(Boolean) &&
      !allTableUnsupported.value),
)
const unavailableCount = computed(
  () => unavailable.value.filter(Boolean).length - tableUnsupportedCount.value,
)
const firstError = computed(() => {
  if (resolveError.value) return resolveError.value
  const q = queries.find((q, i) => i < dciList.value.length && q.isError.value)
  return q?.error?.value ?? null
})

function retryFailed() {
  queries.forEach((q, i) => {
    if (i < dciList.value.length && q.isError.value) q.refetch()
  })
}

const hasNoData = computed(
  () =>
    !isLoading.value &&
    dciList.value.length > 0 &&
    dciList.value.every((_, i) => !queries[i]?.data?.value?.values?.length),
)

// Series in a chart usually share a unit.
const unit = computed(() => {
  for (let i = 0; i < dciList.value.length; i++) {
    const u = queries[i]?.data?.value?.unitName
    if (u) return u
  }
  return ''
})

// The legend choice is measured from the outer box, never the plot area: the plot shrinks when
// the stats table appears, which would flip the choice every frame. The plot is measured only
// for tick density.

const rootRef = ref(null)
const plotRef = ref(null)
const { width: widgetWidth, height: widgetHeight } = useElementSize(rootRef)
const { width: plotWidth } = useElementSize(plotRef)

const chartRef = ref(null)

function resetZoom() {
  chartRef.value?.dispatchAction({ type: 'dataZoom', start: 0, end: 100 })
}

const legendLayout = computed(() =>
  resolveLegendLayout({
    width: widgetWidth.value,
    height: widgetHeight.value,
    showLegend: cfg.value.showLegend !== false,
    extendedLegend: cfg.value.extendedLegend === true,
    seriesCount: dciList.value.length,
    position: cfg.value.legendPosition,
  }),
)

const showLegend = computed(() => legendLayout.value.mode === 'plain')
const showStatsLegend = computed(() => legendLayout.value.mode === 'extended')
const legendPlace = computed(() => legendLayout.value.place)
// Only the stats table changes layout; the plain legend is drawn inside the ECharts canvas.
const statsLegendOnSide = computed(
  () => showStatsLegend.value && isSidePlacement(legendPlace.value),
)

/** The same points the plot draws, per-series units. */
const statsSeries = computed(() =>
  dciList.value.slice(0, MAX_DCIS).map((dci, i) => ({
    name: dci.name || `DCI ${dci.dciId}`,
    color: dci.color ?? theme.seriesColor(i),
    unit: queries[i]?.data?.value?.unitName ?? '',
    points: seriesPoints.value[i],
    unavailable: notDrawn.value[i],
  })),
)

const chartOption = computed(() => {
  const autoScale = cfg.value.autoScale !== false
  const stacked = cfg.value.stacked === true
  const globalArea = cfg.value.area === true
  const useMultipliers = cfg.value.useMultipliers !== false
  const u = unit.value
  const axis = theme.axisStyle.value

  const seriesList = dciList.value.slice(0, MAX_DCIS).map((dci, i) => {
    const points = seriesPoints.value[i]
    const asArea = globalArea || dci.lineChartType === 1
    return {
      name: dci.name || `DCI ${dci.dciId}`,
      type: 'line',
      showSymbol: points.length < 50,
      smooth: false,
      lineStyle: { width: 2 },
      color: dci.color ?? theme.seriesColor(i),
      ...(stacked ? { stack: 'total' } : {}),
      ...(asArea || stacked ? { areaStyle: { opacity: 0.25 } } : {}),
      data: withGapBreaks(points, queries[i]?.data?.value),
    }
  })
  const windowMs = timeRangeSeconds.value * 1000

  const formatValue = (v) => (useMultipliers ? formatWithMultiplier(v) : String(v))
  const gridLeft = 8
  const gridRight = 16
  const LEGEND_BAND = 24
  // A vertical legend gets a fixed column and truncates labels, so a long DCI description
  // cannot eat the plot.
  const SIDE_LEGEND_BAND = 130
  const legendAt = showLegend.value ? legendPlace.value : null
  const legendOnSide = isSidePlacement(legendAt)
  const legendText = theme.legendStyle.value.textStyle
  const unavailableNames = new Set(
    seriesList.filter((_, i) => notDrawn.value[i]).map((s) => s.name),
  )

  return {
    backgroundColor: 'transparent',
    animation: false,
    tooltip: {
      trigger: 'axis',
      confine: true,
      axisPointer: { animation: false },
      ...theme.tooltipStyle.value,
      formatter: (params) => {
        if (!params?.length) return ''
        const date = formatDateTime(params[0].value[0])
        // p.marker is ECharts' own colour-swatch HTML; everything else is server data.
        const lines = params
          .filter((p) => p.value[1] != null)
          .map(
            (p) =>
              `${p.marker}${escapeHtml(p.seriesName)}: ${escapeHtml(formatValue(p.value[1]))}${u ? ' ' + escapeHtml(u) : ''}`,
          )
        return [date, ...lines].join('<br/>')
      },
    },
    legend: legendAt
      ? {
          type: 'scroll',
          ...theme.legendStyle.value,
          // One muted entry with an empty swatch, as ChartValueLegend marks it.
          data: seriesList.map((s, i) =>
            notDrawn.value[i]
              ? {
                  name: s.name,
                  textStyle: { color: theme.ink.value.muted, fontStyle: 'italic' },
                  itemStyle: { color: 'transparent', borderColor: s.color, borderWidth: 1.5 },
                }
              : s.name,
          ),
          formatter: (name) => (unavailableNames.has(name) ? `${name} (unavailable)` : name),
          ...(legendOnSide
            ? {
                orient: 'vertical',
                top: 'middle',
                [legendAt]: 4,
                width: SIDE_LEGEND_BAND,
                textStyle: {
                  ...legendText,
                  width: SIDE_LEGEND_BAND - 24,
                  overflow: 'truncate',
                },
              }
            : {
                orient: 'horizontal',
                ...(legendAt === 'top' ? { top: 0 } : { bottom: 0 }),
                left: 40,
                right: gridRight,
              }),
        }
      : { show: false },
    grid: {
      left: gridLeft + (legendAt === 'left' ? SIDE_LEGEND_BAND + 8 : 0),
      right: gridRight + (legendAt === 'right' ? SIDE_LEGEND_BAND + 8 : 0),
      top: (legendAt === 'top' ? LEGEND_BAND : 0) + 10,
      bottom: (legendAt === 'bottom' ? LEGEND_BAND : 0) + 4,
      containLabel: true,
    },
    xAxis: {
      type: 'time',
      min: windowEnd.value - windowMs,
      max: windowEnd.value,
      // `hideOverlap` in the shared axis style is only the safety net.
      splitNumber: timeAxisSplitNumber(plotWidth.value),
      ...axis,
      splitLine: { show: false },
    },
    yAxis: {
      type: cfg.value.logScaleEnabled ? 'log' : 'value',
      // `scale` false keeps 0 in the range, as legacy does unless the Y base follows the data.
      scale: autoScale && cfg.value.modifyYBase === true,
      ...(autoScale
        ? {}
        : {
            min: cfg.value.minYScaleValue ?? undefined,
            max: cfg.value.maxYScaleValue ?? undefined,
          }),
      name: cfg.value.yAxisLabel || u || undefined,
      nameTextStyle: { fontSize: 11, color: theme.ink.value.muted },
      ...axis,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: cfg.value.showGrid === false ? { show: false } : axis.splitLine,
      axisLabel: { ...axis.axisLabel, formatter: formatValue },
    },
    dataZoom: [{ type: 'inside' }],
    series: seriesList,
  }
})
</script>

<template>
  <div
    ref="rootRef"
    class="line-chart-widget"
    :class="[
      `line-chart-widget--legend-${legendPlace}`,
      { 'line-chart-widget--legend-side': statsLegendOnSide },
    ]"
  >
    <div v-if="isLoading" class="chart-state">
      <i class="pi pi-spin pi-spinner" />
      <span>Loading…</span>
    </div>
    <div v-else-if="hasError" class="chart-state chart-state--error">
      <QueryErrorState :error="firstError" message="Failed to load DCI data" @retry="retryFailed" />
    </div>
    <div v-else-if="allTableUnsupported" class="chart-state">
      <i class="pi pi-table" />
      <span>History of a table DCI column</span>
      <small>Needs a newer server version</small>
    </div>
    <div v-else-if="allMissingCell" class="chart-state">
      <i class="pi pi-table" />
      <span>No table cell chosen</span>
      <small>The chart names no data column for {{ missingCellLabel }}</small>
    </div>
    <div v-else-if="dciList.length === 0" class="chart-state">
      <i class="pi pi-chart-line" />
      <span>No DCIs configured</span>
    </div>
    <template v-else>
      <div
        ref="plotRef"
        class="chart-wrap"
        :class="{ 'chart-wrap--clickable': hasDrillDown }"
        v-bind="drillDownBindings"
      >
        <WheelZoomGate>
          <VChart
            ref="chartRef"
            class="chart"
            :option="chartOption"
            autoresize
            @zr:dblclick="resetZoom"
          />
        </WheelZoomGate>
        <div v-if="hasNoData" class="no-data-overlay">
          <i class="pi pi-chart-line no-data-icon" />
          <span>No values found</span>
        </div>
      </div>
      <ChartStatsLegend v-if="showStatsLegend" :series="statsSeries" :place="legendPlace" />
      <small v-if="tableUnsupportedCount" class="chart-note">
        Not shown: {{ tableUnsupportedCount }} table DCI
        {{ tableUnsupportedCount === 1 ? 'column' : 'columns' }} (needs a newer server version)
      </small>
      <small v-if="missingCellCount" class="chart-note">
        Not shown: {{ missingCellLabel }} with no data column chosen
      </small>
      <!-- Otherwise the legend marks them. -->
      <small
        v-if="unavailableCount && !showLegend && !showStatsLegend"
        class="chart-note"
        :title="UNAVAILABLE_HINT"
      >
        Not shown: {{ unavailableCount }} {{ unavailableCount === 1 ? 'DCI' : 'DCIs' }} the server
        could not read
      </small>
    </template>
  </div>
</template>

<style scoped>
.line-chart-widget {
  display: flex;
  /* A side legend turns the widget into a row instead. */
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.line-chart-widget--legend-side {
  flex-direction: row;
}

.chart-wrap {
  flex: 1;
  position: relative;
  min-width: 0;
  min-height: 0;
}

/* A widget has less room than a full-page chart, so the table gets a larger share. */
.line-chart-widget--legend-top :deep(.chart-legend),
.line-chart-widget--legend-bottom :deep(.chart-legend) {
  max-height: 40%;
}

.chart-wrap--clickable {
  cursor: pointer;
}

.chart {
  width: 100%;
  height: 100%;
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

.chart-state small,
.chart-note {
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
}

.chart-note {
  flex-shrink: 0;
  padding: 0.125rem 0.5rem;
}

.chart-state--error {
  color: var(--p-red-400, #f87171);
}

.no-data-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  background: color-mix(in srgb, var(--p-surface-card) 75%, transparent);
  color: var(--p-text-muted-color);
  font-size: 0.8125rem;
  pointer-events: none;
}

.no-data-icon {
  font-size: 1.25rem;
  opacity: 0.5;
}
</style>
