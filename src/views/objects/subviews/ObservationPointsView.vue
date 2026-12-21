<script setup>
/**
 * A traffic observer: its connection to the traffic analyzer, and the observation points it
 * discovered, which can be taken into or out of scope.
 */
import { computed, inject, ref, watch } from 'vue'
import { useToast } from 'primevue/usetoast'
import AppLink from '@/components/common/AppLink.vue'
import StatusTag from '@/components/common/StatusTag.vue'
import InfoCard from '@/components/objects/InfoCard.vue'
import NodeTableView from '@/components/objects/NodeTableView.vue'
import { hasObjectRight } from '@/auth/objectAccessRights'
import {
  useObject,
  useObjectChildren,
  useUpdateObjectProperties,
} from '@/queries/useObjectQueries'
import { useTrafficMetrics } from '@/queries/useTrafficQueries'
import { getStatusInfo } from '@/utils/objectUtils'
import { objectTarget } from '@/utils/routeTargets'
import { formatDateTime } from '@/utils/timeFormat'
import {
  OBSERVER_CAPABILITIES,
  connectionStateLabel,
  pointStateLabel,
  samplingRateLabel,
} from '@/utils/trafficDisplay'

const props = defineProps({
  object: { type: Object, required: true },
})

const toast = useToast()
const updateProperties = useUpdateObjectProperties()

const observerId = computed(() => props.object.id)
const { data: observer, refetch: refetchObserver } = useObject(observerId)
const points = useObjectChildren(observerId, ['ObservationPoint'])

const backend = computed(() => {
  const o = observer.value
  if (!o?.backendProduct) return 'Unknown'
  const edition = o.backendEdition ? ` (${o.backendEdition})` : ''
  return `${o.backendProduct} ${o.backendVersion}${edition}`
})

const capabilities = computed(() =>
  OBSERVER_CAPABILITIES.filter((c) => observer.value?.capabilities?.[c.key])
    .map((c) => c.label)
    .join(', '),
)

const lastDiscovery = computed(() => {
  const o = observer.value
  const time = formatDateTime(o?.lastDiscoveryTime)
  if (!time) return 'never'
  const result = o.lastDiscoveryStatus === 0 ? 'successful' : 'failed'
  return `${time} - ${result}${o.lastDiscoveryMessage ? ` (${o.lastDiscoveryMessage})` : ''}`
})

const syncSupported = computed(() => !!observer.value?.capabilities?.syncHostAliases)
const syncEnabled = computed(() => {
  let config = observer.value?.syncConfig
  if (typeof config === 'string') {
    try {
      config = JSON.parse(config)
    } catch {
      config = null
    }
  }
  return config?.hostAliases?.enabled === true
})

const SYNC_METRICS = [
  'Sync.HostAliases.LastRun',
  'Sync.HostAliases.RecordsSynced',
  'Sync.HostAliases.Errors',
]
const syncMetrics = useTrafficMetrics(observerId, SYNC_METRICS, {
  enabled: computed(() => syncSupported.value && syncEnabled.value),
})

const syncStatus = computed(() => {
  if (!observer.value) return ''
  if (!syncSupported.value) return 'not supported by backend'
  if (!syncEnabled.value) return 'disabled'
  const v = syncMetrics.data.value
  const lastRun = Number(v?.['Sync.HostAliases.LastRun'])
  if (!v || !Number.isFinite(lastRun)) return 'enabled'
  if (lastRun <= 0) return 'enabled; not run yet'
  const records = v['Sync.HostAliases.RecordsSynced']?.trim() ?? '?'
  const errors = v['Sync.HostAliases.Errors']?.trim() ?? '?'
  return `enabled; last run ${formatDateTime(lastRun, { unixSeconds: true })}, ${records} records, ${errors} failed runs`
})

const rows = computed(() =>
  (points.data.value ?? []).map((p) => ({
    id: p.id,
    point: p,
    name: p.name,
    externalId: p.externalId,
    pointType: p.pointType,
    state: pointStateLabel(p.pointState),
    providerState: p.providerState,
    sampling: samplingRateLabel(p.samplingRate),
    samplingSort: p.samplingRate,
    inScope: p.inScope ? 'Yes' : 'No',
    lastDiscovery: formatDateTime(p.lastDiscoveryTime) ?? '',
    lastDiscoverySort: p.lastDiscoveryTime ? Date.parse(p.lastDiscoveryTime) : 0,
    status: p.status,
    statusText: getStatusInfo(p.status).label,
  })),
)

const COLUMNS = [
  { id: 'id', field: 'id', label: 'ID', sortable: true, width: 70 },
  { id: 'name', field: 'name', label: 'Name', sortable: true, width: 200 },
  { id: 'externalId', field: 'externalId', label: 'External ID', sortable: true, width: 120 },
  { id: 'pointType', field: 'pointType', label: 'Type', sortable: true, width: 100 },
  { id: 'state', field: 'state', label: 'State', sortable: true, width: 90 },
  {
    id: 'providerState',
    field: 'providerState',
    label: 'Provider State',
    sortable: true,
    width: 120,
  },
  {
    id: 'sampling',
    field: 'sampling',
    sortField: 'samplingSort',
    label: 'Sampling',
    sortable: true,
    width: 100,
  },
  { id: 'inScope', field: 'inScope', label: 'In Scope', sortable: true, width: 90 },
  {
    id: 'lastDiscovery',
    field: 'lastDiscovery',
    sortField: 'lastDiscoverySort',
    label: 'Last Discovery',
    sortable: true,
    width: 180,
  },
  { id: 'status', field: 'statusText', sortField: 'status', label: 'Status', sortable: true, width: 110 },
]

const FILTER_FIELDS = ['name', 'externalId', 'pointType', 'state', 'providerState']
const COPY_FIELDS = ['id', 'name', 'externalId', 'pointType', 'state', 'providerState', 'sampling']

const updating = ref(false)

async function setScope(targets, inScope) {
  updating.value = true
  const results = await Promise.allSettled(
    targets.map((row) => updateProperties.mutateAsync({ id: row.id, payload: { inScope } })),
  )
  updating.value = false
  const failed = results.filter((r) => r.status === 'rejected')
  if (failed.length) {
    toast.add({
      severity: 'error',
      summary: 'Cannot update observation point scope',
      detail: failed[0].reason?.message,
      life: 5000,
    })
  }
}

function scopeActions(targets) {
  const canModify = targets.every((row) => hasObjectRight(row.point, 'MODIFY'))
  const disabled = !canModify || updating.value
  return [
    {
      label: 'Include in Scope',
      icon: 'pi pi-check-circle',
      disabled: disabled || targets.every((row) => row.point.inScope),
      command: () => setScope(targets, true),
    },
    {
      label: 'Exclude from Scope',
      icon: 'pi pi-ban',
      disabled: disabled || targets.every((row) => !row.point.inScope),
      command: () => setScope(targets, false),
    },
  ]
}

const refreshSignal = inject('viewRefreshSignal', null)
if (refreshSignal) {
  watch(refreshSignal, () => {
    refetchObserver()
    points.refetch()
    if (syncSupported.value && syncEnabled.value) syncMetrics.refetch()
  })
}
</script>

<template>
  <div class="observation-points">
    <InfoCard title="Traffic analyzer" class="observation-points__header">
      <dl class="info-list">
        <div class="info-row">
          <dt>Connection state</dt>
          <dd>{{ observer ? connectionStateLabel(observer.connectionState) : '' }}</dd>
        </div>
        <div class="info-row">
          <dt>Backend</dt>
          <dd>{{ observer ? backend : '' }}</dd>
        </div>
        <div class="info-row">
          <dt>Capabilities</dt>
          <dd>{{ capabilities || (observer ? 'none' : '') }}</dd>
        </div>
        <div class="info-row">
          <dt>Last discovery</dt>
          <dd>{{ observer ? lastDiscovery : '' }}</dd>
        </div>
        <div class="info-row">
          <dt>Host alias sync</dt>
          <dd>{{ syncStatus }}</dd>
        </div>
      </dl>
    </InfoCard>
    <NodeTableView
      class="observation-points__table"
      storage-key="observation-points"
      :export-name="`observation-points-${object.name}`"
      :columns="COLUMNS"
      :rows="rows"
      :loading="points.isLoading.value"
      :is-fetching="points.isFetching.value"
      :error="points.isError.value ? points.error.value : null"
      sort-field="name"
      :sort-order="1"
      :filter-fields="FILTER_FIELDS"
      filter-placeholder="Filter observation points..."
      noun="observation point"
      noun-plural="observation points"
      empty-message="No observation points discovered yet."
      :copy-fields="COPY_FIELDS"
      selectable
      :selection-actions="scopeActions"
      :menu-items="scopeActions"
      @retry="points.refetch()"
    >
      <template #cell="{ col, row }">
        <AppLink
          v-if="col.id === 'name'"
          :to="objectTarget(row.point, 'pointTraffic')"
          class="cell-link"
          @click.stop
          >{{ row.name }}</AppLink
        >
        <StatusTag v-else-if="col.id === 'status'" :status="row.status" />
        <span v-else>{{ row[col.field] || '--' }}</span>
      </template>
    </NodeTableView>
  </div>
</template>

<style scoped>
.observation-points {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  height: 100%;
  min-height: 0;
}

.observation-points__header {
  flex: none;
  margin: 1rem 1rem 0;
}

.observation-points__table {
  flex: 1;
  min-height: 0;
}

.info-list {
  margin: 0;
  display: flex;
  flex-direction: column;
}

.info-row {
  display: grid;
  grid-template-columns: minmax(6.5rem, 9rem) minmax(0, 1fr);
  gap: 0.75rem;
  align-items: baseline;
  padding: 0.375rem 0;
  border-bottom: 1px solid var(--p-surface-border);
}

.info-row:last-child {
  border-bottom: none;
}

.info-row dt {
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
  text-transform: uppercase;
  letter-spacing: 0.02em;
}

.info-row dd {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 500;
  word-break: break-word;
}

.cell-link {
  color: var(--p-primary-color);
  text-decoration: none;
}

.cell-link:hover {
  text-decoration: underline;
}
</style>
