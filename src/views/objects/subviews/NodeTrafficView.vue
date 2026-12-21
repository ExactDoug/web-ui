<script setup>
/**
 * Traffic of a node as its observation points see it: one record per point and host, and for
 * the selected record live figures, throughput history, application breakdown and peers.
 * Clicking an application adds its history to the throughput chart.
 */
import { computed, inject, ref, watch } from 'vue'
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  Bell,
  Gauge,
  RotateCcw,
} from 'lucide-vue-next'
import TrafficCard from '@/components/traffic/TrafficCard.vue'
import TrafficBreakdownChart from '@/components/traffic/TrafficBreakdownChart.vue'
import TrafficFigures from '@/components/traffic/TrafficFigures.vue'
import TrafficHistoryChart from '@/components/traffic/TrafficHistoryChart.vue'
import TrafficTable from '@/components/traffic/TrafficTable.vue'
import { useObject } from '@/queries/useObjectQueries'
import { useTrafficMetrics, useTrafficTable } from '@/queries/useTrafficQueries'
import {
  breakdownItems,
  formatBps,
  formatBytes,
  formatCount,
  observerHas,
  parseHostInstance,
} from '@/utils/trafficDisplay'

const props = defineProps({
  object: { type: Object, required: true },
})

const SELECT_RECORD = 'Select observation point record'
const NOT_SUPPORTED = 'Not supported by traffic analyzer'

const nodeId = computed(() => props.object.id)

const records = useTrafficTable(nodeId, 'Traffic.ObservationPoints', { origin: 'internal' })

const selectedInstance = ref(null)
const selectedApplication = ref(null)

watch(nodeId, () => {
  selectedInstance.value = null
  selectedApplication.value = null
})

// The first record is selected; a record that is gone is replaced by the first one.
watch(
  () => records.data.value,
  (data) => {
    if (!data) return
    const rows = data.rows
    if (rows.some((r) => r.INSTANCE === selectedInstance.value)) return
    selectedInstance.value = rows[0]?.INSTANCE ?? null
  },
  { immediate: true },
)

const selectedRecord = computed(
  () => records.data.value?.rows.find((r) => r.INSTANCE === selectedInstance.value) ?? null,
)

function selectRecord(row) {
  if (row.INSTANCE === selectedInstance.value) return
  selectedInstance.value = row.INSTANCE
  selectedApplication.value = null
}

const pointId = computed(() => parseHostInstance(selectedInstance.value)?.pointId ?? null)
const { data: point } = useObject(pointId)
const { data: observer } = useObject(() => point.value?.observerId || null)

/** Until the observer is known, a table is read and the server decides. */
const supports = (capability) => observerHas(observer.value, capability) !== false

const STAT_METRICS = ['Throughput', 'BytesIn', 'BytesOut', 'ActiveFlows', 'TcpRetransmits', 'Alerts']
const metricNames = computed(() =>
  selectedInstance.value ? STAT_METRICS.map((m) => `Host.${m}(${selectedInstance.value})`) : [],
)
const metrics = useTrafficMetrics(nodeId, metricNames)

const figures = computed(() => {
  const v = metrics.data.value ?? {}
  const value = (name) => v[`Host.${name}(${selectedInstance.value})`] ?? null
  return [
    { id: 'throughput', label: 'Throughput', icon: Gauge, value: formatBps(value('Throughput')) },
    { id: 'in', label: 'Bytes (in)', icon: ArrowDownToLine, value: formatBytes(value('BytesIn')) },
    {
      id: 'out',
      label: 'Bytes (out)',
      icon: ArrowUpFromLine,
      value: formatBytes(value('BytesOut')),
    },
    { id: 'flows', label: 'Active flows', icon: Activity, value: formatCount(value('ActiveFlows')) },
    {
      id: 'retransmits',
      label: 'TCP retransmits',
      icon: RotateCcw,
      value: formatCount(value('TcpRetransmits')),
    },
    { id: 'alerts', label: 'Alerts', icon: Bell, value: formatCount(value('Alerts')) },
  ]
})

const l7Supported = computed(() => supports('hostL7Breakdown'))
const peersSupported = computed(() => supports('hostPeers'))
const hostTable = (name) =>
  computed(() => (selectedInstance.value ? `Host.${name}(${selectedInstance.value})` : null))
const l7 = useTrafficTable(nodeId, hostTable('L7Breakdown'), { enabled: l7Supported })
const peers = useTrafficTable(nodeId, hostTable('Peers'), { enabled: peersSupported })

const l7Items = computed(() =>
  breakdownItems(l7.data.value?.rows, 'APPLICATION', ['BYTES_SENT', 'BYTES_RCVD'], 8),
)

const selectedL7Row = computed(
  () => l7.data.value?.rows.find((r) => r.APPLICATION === selectedApplication.value) ?? null,
)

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
  const instance = selectedInstance.value
  if (!instance) return []
  const series = [
    { label: 'Throughput', metric: 'Throughput', dciName: `Host.Throughput(${instance})` },
  ]
  const app = selectedApplication.value
  if (app) series.push({ label: app, metric: `L7:${app}` })
  return series
})

const detailMessage = (supported) =>
  !selectedInstance.value ? SELECT_RECORD : supported ? 'No data' : NOT_SUPPORTED

const refreshSignal = inject('viewRefreshSignal', null)
if (refreshSignal) {
  watch(refreshSignal, () => {
    records.refetch()
    if (!selectedInstance.value) return
    metrics.refetch()
    if (l7Supported.value) l7.refetch()
    if (peersSupported.value) peers.refetch()
  })
}
</script>

<template>
  <div class="traffic-view">
    <TrafficCard title="Observation points" icon="pi pi-eye">
      <TrafficTable
        class="traffic-records"
        :records="records.data.value ?? null"
        :loading="records.isLoading.value"
        :error="records.isError.value ? records.error.value : null"
        sort-field="POINT"
        :sort-order="1"
        :hidden-columns="['INSTANCE', 'POINT_ID', 'HOST_KEY']"
        :selected-id="selectedRecord?.id ?? null"
        selectable
        empty-message="No traffic analyzer sees this node"
        storage-key="traffic-node-records"
        @select="selectRecord"
        @retry="records.refetch()"
      />
    </TrafficCard>

    <TrafficFigures :figures="figures" />

    <TrafficCard title="Throughput history" icon="pi pi-chart-line" class="traffic-history">
      <TrafficHistoryChart
        :object-id="nodeId"
        :instance="selectedInstance"
        :series="historySeries"
        :analyzer-history="!!observer?.capabilities?.historicalTimeseries"
        :placeholder="selectedInstance ? null : SELECT_RECORD"
        no-data-message="No history available. The traffic analyzer keeps no timeseries for this host (enable host timeseries in the traffic analyzer to get history of non-local hosts), and there is no Host.Throughput DCI for this record."
      />
    </TrafficCard>

    <div class="traffic-columns">
      <TrafficCard title="Application breakdown" icon="pi pi-chart-bar">
        <div class="traffic-l7">
          <TrafficBreakdownChart
            class="traffic-l7__chart"
            type="pie"
            :items="selectedInstance && l7Supported ? l7Items : []"
            :empty-message="detailMessage(l7Supported)"
          />
          <div class="traffic-l7__separator" aria-hidden="true" />
          <TrafficTable
            class="traffic-l7__table"
            :records="selectedInstance && l7Supported ? (l7.data.value ?? null) : null"
            :loading="l7.isLoading.value"
            :error="l7.isError.value ? l7.error.value : null"
            sort-field="BYTES_RCVD"
            :selected-id="selectedL7Row?.id ?? null"
            selectable
            :empty-message="detailMessage(l7Supported)"
            storage-key="traffic-node-l7"
            @select="selectApplication"
            @retry="l7.refetch()"
          />
        </div>
      </TrafficCard>

      <TrafficCard title="Peers" icon="pi pi-arrow-right-arrow-left">
        <TrafficTable
          class="traffic-peers"
          :records="selectedInstance && peersSupported ? (peers.data.value ?? null) : null"
          :loading="peers.isLoading.value"
          :error="peers.isError.value ? peers.error.value : null"
          sort-field="BYTES_SENT"
          :hidden-columns="['PEER_KEY']"
          :empty-message="detailMessage(peersSupported)"
          storage-key="traffic-node-peers"
          @retry="peers.refetch()"
        />
      </TrafficCard>
    </div>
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

.traffic-records {
  height: 9rem;
}

.traffic-history {
  height: 20rem;
}

.traffic-columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(32rem, 1fr));
  gap: 0.5rem;
}

.traffic-l7 {
  display: flex;
  height: 20rem;
}

.traffic-l7__chart {
  flex: 2 1 14rem;
}

.traffic-l7__separator {
  flex: none;
  width: 1px;
  background: var(--p-content-border-color);
}

.traffic-l7__table {
  flex: 3 1 20rem;
  min-width: 0;
}

.traffic-peers {
  height: 20rem;
}
</style>
