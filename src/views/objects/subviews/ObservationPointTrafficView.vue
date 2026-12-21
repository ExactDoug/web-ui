<script setup>
/**
 * Live figures, throughput history, application breakdown, top talkers and active hosts of an
 * observation point, read from its traffic analyzer. Clicking an application adds its history
 * to the throughput chart.
 */
import { computed, inject, ref, watch } from 'vue'
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  MonitorSmartphone,
  RotateCcw,
  TriangleAlert,
} from 'lucide-vue-next'
import TrafficCard from '@/components/traffic/TrafficCard.vue'
import TrafficBreakdownChart from '@/components/traffic/TrafficBreakdownChart.vue'
import TrafficFigures from '@/components/traffic/TrafficFigures.vue'
import TrafficHistoryChart from '@/components/traffic/TrafficHistoryChart.vue'
import TrafficTable from '@/components/traffic/TrafficTable.vue'
import { useObject } from '@/queries/useObjectQueries'
import { useActiveHosts, useTrafficMetrics, useTrafficTable } from '@/queries/useTrafficQueries'
import {
  breakdownItems,
  formatBps,
  formatCount,
  observerHas,
} from '@/utils/trafficDisplay'

const props = defineProps({
  object: { type: Object, required: true },
})

const NOT_SUPPORTED = 'Not supported by traffic analyzer'

const pointId = computed(() => props.object.id)
const { data: point } = useObject(pointId)
const { data: observer } = useObject(() => point.value?.observerId || null)

/** Until the observer is known, a table is read and the server decides. */
const supports = (capability) => observerHas(observer.value, capability) !== false

const STAT_METRICS = [
  'ThroughputIn',
  'ThroughputOut',
  'ActiveHosts',
  'ActiveFlows',
  'Drops',
  'TcpRetransmits',
]
const metrics = useTrafficMetrics(pointId, STAT_METRICS)

const figures = computed(() => {
  const v = metrics.data.value ?? {}
  return [
    { id: 'in', label: 'Throughput (in)', icon: ArrowDownToLine, value: formatBps(v.ThroughputIn) },
    {
      id: 'out',
      label: 'Throughput (out)',
      icon: ArrowUpFromLine,
      value: formatBps(v.ThroughputOut),
    },
    {
      id: 'hosts',
      label: 'Active hosts',
      icon: MonitorSmartphone,
      value: formatCount(v.ActiveHosts),
    },
    { id: 'flows', label: 'Active flows', icon: Activity, value: formatCount(v.ActiveFlows) },
    { id: 'drops', label: 'Drops', icon: TriangleAlert, value: formatCount(v.Drops) },
    {
      id: 'retransmits',
      label: 'TCP retransmits',
      icon: RotateCcw,
      value: formatCount(v.TcpRetransmits),
    },
  ]
})

const l7Supported = computed(() => supports('pointL7Breakdown'))
const topTalkersSupported = computed(() => supports('pointTopTalkers'))
const l7 = useTrafficTable(pointId, 'L7Breakdown', { enabled: l7Supported })
const topTalkers = useTrafficTable(pointId, 'TopTalkers', { enabled: topTalkersSupported })
const activeHosts = useActiveHosts(pointId)

const l7Items = computed(() =>
  breakdownItems(l7.data.value?.rows, 'APPLICATION', ['BYTES_SENT', 'BYTES_RCVD'], 10),
)
const topTalkerItems = computed(() =>
  breakdownItems(topTalkers.data.value?.rows, 'HOST', ['BYTES'], 10),
)

const selectedApplication = ref(null)
const selectedL7Row = computed(
  () => l7.data.value?.rows.find((r) => r.APPLICATION === selectedApplication.value) ?? null,
)

watch(pointId, () => {
  selectedApplication.value = null
})

// An application that left the breakdown leaves the chart too.
watch(
  () => l7.data.value,
  (data) => {
    if (data && selectedApplication.value && !selectedL7Row.value) selectedApplication.value = null
  },
)

function selectApplication(row) {
  selectedApplication.value =
    row.APPLICATION === selectedApplication.value ? null : (row.APPLICATION ?? null)
}

const historySeries = computed(() => {
  const series = [
    { label: 'In', metric: 'ThroughputIn', dciName: 'ThroughputIn' },
    { label: 'Out', metric: 'ThroughputOut', dciName: 'ThroughputOut' },
  ]
  const app = selectedApplication.value
  if (app) {
    series.push({
      label: app,
      metric: `L7:${app}`,
      tableDciPrefix: 'L7Breakdown',
      tableInstance: app,
    })
  }
  return series
})

const refreshSignal = inject('viewRefreshSignal', null)
if (refreshSignal) {
  watch(refreshSignal, () => {
    metrics.refetch()
    if (l7Supported.value) l7.refetch()
    if (topTalkersSupported.value) topTalkers.refetch()
    activeHosts.refetch()
  })
}
</script>

<template>
  <div class="traffic-view">
    <TrafficFigures :figures="figures" />

    <TrafficCard title="Throughput history" icon="pi pi-chart-line" class="traffic-history">
      <TrafficHistoryChart
        :object-id="pointId"
        :series="historySeries"
        :analyzer-history="!!observer?.capabilities?.historicalTimeseries"
        no-data-message="No history available. The traffic analyzer keeps no timeseries for this observation point, and it has no ThroughputIn and ThroughputOut DCIs."
      />
    </TrafficCard>

    <div class="traffic-columns">
      <TrafficCard title="Application breakdown" icon="pi pi-chart-bar">
        <div class="traffic-split">
          <TrafficBreakdownChart
            class="traffic-split__chart"
            :items="l7Items"
            :empty-message="l7Supported ? 'No data' : NOT_SUPPORTED"
          />
          <TrafficTable
            v-if="l7Supported"
            class="traffic-split__table"
            :records="l7.data.value ?? null"
            :loading="l7.isLoading.value"
            :error="l7.isError.value ? l7.error.value : null"
            sort-field="BYTES_RCVD"
            :selected-id="selectedL7Row?.id ?? null"
            selectable
            storage-key="traffic-point-l7"
            @select="selectApplication"
            @retry="l7.refetch()"
          />
        </div>
      </TrafficCard>

      <TrafficCard title="Top talkers" icon="pi pi-users">
        <div class="traffic-split">
          <TrafficBreakdownChart
            class="traffic-split__chart"
            :items="topTalkerItems"
            :empty-message="topTalkersSupported ? 'No data' : NOT_SUPPORTED"
          />
          <TrafficTable
            v-if="topTalkersSupported"
            class="traffic-split__table"
            :records="topTalkers.data.value ?? null"
            :loading="topTalkers.isLoading.value"
            :error="topTalkers.isError.value ? topTalkers.error.value : null"
            sort-field="BYTES"
            :hidden-columns="['HOST_KEY']"
            storage-key="traffic-point-top-talkers"
            @retry="topTalkers.refetch()"
          />
        </div>
      </TrafficCard>
    </div>

    <TrafficCard title="Active hosts" icon="pi pi-desktop">
      <TrafficTable
        class="traffic-hosts"
        :records="activeHosts.data.value ?? null"
        :loading="activeHosts.isLoading.value"
        :error="activeHosts.isError.value ? activeHosts.error.value : null"
        sort-field="NAME"
        :sort-order="1"
        :hidden-columns="['HOST_KEY']"
        empty-message="No active hosts"
        storage-key="traffic-point-active-hosts"
        @retry="activeHosts.refetch()"
      />
    </TrafficCard>
  </div>
</template>

<style scoped>
.traffic-view {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.5rem;
  height: 100%;
  overflow-y: auto;
}

.traffic-view > * {
  flex-shrink: 0;
}

.traffic-history {
  height: 20rem;
}

.traffic-columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(28rem, 1fr));
  gap: 0.5rem;
}

.traffic-split {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.traffic-split__chart {
  height: 14rem;
}

.traffic-split__table {
  flex: none;
  height: 16rem;
}

.traffic-hosts {
  height: 20rem;
}
</style>
