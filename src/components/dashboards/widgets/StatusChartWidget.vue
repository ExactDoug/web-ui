<script setup>
import { computed, ref } from 'vue'
import { use } from 'echarts/core'
import { BarChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import VChart from 'vue-echarts'
import QueryErrorState from '@/components/common/QueryErrorState.vue'
import ChartValueLegend from '@/components/common/ChartValueLegend.vue'
import { useObjectSubTree } from '@/queries/useObjectQueries'
import { getStatusInfo, getStatusHexColor } from '@/utils/objectUtils'
import { useChartTheme } from '@/utils/chartTheme'
import { buildBarOption } from '@/utils/chartOptions'
import { countDeviceStatuses } from '@/utils/statusMapObjects'
import { useWidgetDrillDown } from '@/composables/useWidgetDrillDown'
import { useChartLegend } from '@/composables/useChartLegend'
import { useElementSize } from '@/composables/useElementSize'
import { useEffectiveObjectId } from '@/composables/useDashboardContext'

use([BarChart, GridComponent, TooltipComponent, CanvasRenderer])

const props = defineProps({
  widget: { type: Object, required: true },
})

const cfg = computed(() => props.widget.config ?? {})
const effectiveObjectId = useEffectiveObjectId(() => cfg.value.objectId)
const objectId = computed(() => effectiveObjectId.value || null)

const theme = useChartTheme()
const { hasDrillDown, drillDownBindings } = useWidgetDrillDown(cfg)

const { data: subTree, isLoading, isError, error, refetch } = useObjectSubTree(objectId)

const items = computed(() =>
  countDeviceStatuses(subTree.value).map(({ status, count }) => ({
    name: getStatusInfo(status).label,
    value: count,
    color: getStatusHexColor(status),
  })),
)

// Legacy ObjectStatusChartElement: always on the right, with value and share of the total.
const legendCfg = computed(() => ({
  showLegend: cfg.value.showLegend !== false,
  extendedLegend: true,
  legendPosition: 'right',
  showPercentInLegend: true,
}))
const { rootRef, legendItems, showLegend, legendExtended, legendPlace, legendOnSide } =
  useChartLegend(legendCfg, items, theme)

const plotRef = ref(null)
const { width: plotWidth } = useElementSize(plotRef)

const chartOption = computed(() =>
  buildBarOption({
    items: items.value,
    transposed: cfg.value.transposed === true,
    theme,
    valueFormatter: (v) => String(Math.round(v)),
    plotWidth: plotWidth.value,
  }),
)
</script>

<template>
  <div
    ref="rootRef"
    class="status-chart-widget"
    :class="{ 'status-chart-widget--legend-side': legendOnSide }"
  >
    <div v-if="!objectId" class="chart-state">
      <i class="pi pi-chart-bar" />
      <span>No root object configured</span>
    </div>
    <div v-else-if="isLoading" class="chart-state">
      <i class="pi pi-spin pi-spinner" />
      <span>Loading…</span>
    </div>
    <div v-else-if="isError" class="chart-state chart-state--error">
      <QueryErrorState :error="error" message="Failed to load object status" @retry="refetch" />
    </div>
    <template v-else>
      <div
        ref="plotRef"
        class="chart-wrap"
        :class="{ 'chart-wrap--clickable': hasDrillDown }"
        v-bind="drillDownBindings"
      >
        <VChart class="chart" :option="chartOption" autoresize />
      </div>
      <ChartValueLegend
        v-if="showLegend"
        :items="legendItems"
        :place="legendPlace"
        :extended="legendExtended"
        show-percent
      />
    </template>
  </div>
</template>

<style scoped>
.status-chart-widget {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.status-chart-widget--legend-side {
  flex-direction: row;
}

.chart-wrap {
  flex: 1;
  position: relative;
  min-width: 0;
  min-height: 0;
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

.chart-state--error {
  color: var(--p-red-400, #f87171);
}
</style>
