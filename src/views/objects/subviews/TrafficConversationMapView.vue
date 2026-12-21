<script setup>
/**
 * Conversation map of a node on one of its observation points, refreshed every 30 seconds.
 * The route query names the point and host record (`point`, `host`); without them, or when the
 * record is gone, the record with the most traffic is shown.
 */
import { computed, inject, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Button from 'primevue/button'
import Select from 'primevue/select'
import ContextMenu from 'primevue/contextmenu'
import { useToast } from 'primevue/usetoast'
import LoadingState from '@/components/common/LoadingState.vue'
import QueryErrorState from '@/components/common/QueryErrorState.vue'
import TrafficConversationMap from '@/components/traffic/TrafficConversationMap.vue'
import { useHostPeers, useTrafficMetrics, useTrafficTable } from '@/queries/useTrafficQueries'
import { menuAnchorEvent } from '@/utils/menuAnchor'
import { objectTarget } from '@/utils/routeTargets'
import { toNumber } from '@/utils/trafficDisplay'
import {
  GROUP_PREFIX,
  MAX_ELEMENTS,
  buildConversationGraph,
} from '@/utils/trafficConversationMap'

const props = defineProps({
  object: { type: Object, required: true },
})

const REFRESH_INTERVAL = 30 * 1000

const route = useRoute()
const router = useRouter()
const toast = useToast()

const nodeId = computed(() => props.object.id)
const records = useTrafficTable(nodeId, 'Traffic.ObservationPoints', { origin: 'internal' })
const recordRows = computed(() => records.data.value?.rows ?? [])

const metricNames = computed(() =>
  recordRows.value.flatMap((r) => [`Host.BytesIn(${r.INSTANCE})`, `Host.BytesOut(${r.INSTANCE})`]),
)
const volumes = useTrafficMetrics(nodeId, metricNames, {
  enabled: computed(() => recordRows.value.length > 1),
})

const pointId = ref(null)
const rootKey = ref(null)
const expanded = ref([])
const fullyExpanded = ref(new Set())
const pendingExpansion = ref(null)

function reset() {
  expanded.value = rootKey.value ? [rootKey.value] : []
  fullyExpanded.value = new Set()
  pendingExpansion.value = null
}

function selectRecord(record) {
  pointId.value = record ? toNumber(record.POINT_ID) : null
  rootKey.value = record?.HOST_KEY ?? null
  reset()
}

// The record named in the route, else the busiest one once volumes are known.
watch(
  [recordRows, () => volumes.data.value, () => route.query.point, () => route.query.host],
  () => {
    const rows = recordRows.value
    if (!records.data.value) return
    const current = rows.find(
      (r) => toNumber(r.POINT_ID) === pointId.value && r.HOST_KEY === rootKey.value,
    )
    if (current) return
    const requested = rows.find(
      (r) => String(r.POINT_ID) === String(route.query.point) && r.HOST_KEY === route.query.host,
    )
    if (requested) {
      selectRecord(requested)
      return
    }
    if (rows.length > 1 && !volumes.data.value) return
    const volume = (r) =>
      (toNumber(volumes.data.value?.[`Host.BytesIn(${r.INSTANCE})`]) ?? 0) +
      (toNumber(volumes.data.value?.[`Host.BytesOut(${r.INSTANCE})`]) ?? 0)
    const best = [...rows].sort((a, b) => volume(b) - volume(a))[0] ?? null
    selectRecord(best)
  },
  { immediate: true },
)

const recordOptions = computed(() =>
  recordRows.value.map((r) => ({
    label: `${r.POINT} (${r.OBSERVER})`,
    value: r.INSTANCE,
    record: r,
  })),
)
const selectedInstance = computed(() =>
  pointId.value && rootKey.value ? `${pointId.value}:${rootKey.value}` : null,
)

function onRecordChange(instance) {
  const option = recordOptions.value.find((o) => o.value === instance)
  if (option) selectRecord(option.record)
}

const peers = useHostPeers(pointId, expanded, { refetchInterval: REFRESH_INTERVAL })

const graph = computed(() =>
  buildConversationGraph({
    root: {
      key: rootKey.value,
      label: props.object.name,
      ip: null,
      vlan: 0,
      nodeId: nodeId.value,
      nodeName: props.object.name,
      parentKey: null,
    },
    expanded: expanded.value,
    fullyExpanded: fullyExpanded.value,
    peerRows: peers.peerRows.value,
  }),
)

// An expansion that would make the map unreadable is taken back once its peers are read.
watch(graph, (g) => {
  const pending = pendingExpansion.value
  if (!pending) return
  const hostKey = pending.startsWith(GROUP_PREFIX) ? pending.slice(GROUP_PREFIX.length) : pending
  if (!peers.peerRows.value.has(hostKey)) return
  pendingExpansion.value = null
  if (g.elementCount <= MAX_ELEMENTS) return
  if (pending.startsWith(GROUP_PREFIX)) {
    const next = new Set(fullyExpanded.value)
    next.delete(hostKey)
    fullyExpanded.value = next
  } else {
    expanded.value = expanded.value.filter((k) => k !== hostKey)
  }
  toast.add({
    severity: 'warn',
    summary: `Cannot show more peers: the map would have more than ${MAX_ELEMENTS} elements`,
    life: 5000,
  })
})

const expandedSet = computed(() => new Set(expanded.value))

function expand(key) {
  if (expandedSet.value.has(key)) return
  expanded.value = [...expanded.value, key]
  pendingExpansion.value = key
}

function showAll(groupKey) {
  const hostKey = groupKey.slice(GROUP_PREFIX.length)
  fullyExpanded.value = new Set([...fullyExpanded.value, hostKey])
  pendingExpansion.value = groupKey
}

function collapse(key) {
  if (fullyExpanded.value.has(key)) {
    const next = new Set(fullyExpanded.value)
    next.delete(key)
    fullyExpanded.value = next
  } else if (key !== rootKey.value) {
    expanded.value = expanded.value.filter((k) => k !== key)
  }
}

function toggle(key) {
  if (key.startsWith(GROUP_PREFIX)) showAll(key)
  else if (expandedSet.value.has(key)) collapse(key)
  else expand(key)
}

const menu = ref(null)
const menuItems = ref([])

function showMenu(event, key) {
  const items = []
  if (key.startsWith(GROUP_PREFIX)) {
    const hostKey = key.slice(GROUP_PREFIX.length)
    items.push({ label: 'Show all peers', icon: 'pi pi-plus', command: () => showAll(key) })
    if (hostKey !== rootKey.value) {
      items.push({ label: 'Hide peers', icon: 'pi pi-minus', command: () => collapse(hostKey) })
    }
  } else if (!expandedSet.value.has(key)) {
    items.push({ label: 'Show peers', icon: 'pi pi-plus', command: () => expand(key) })
  } else if (key !== rootKey.value || fullyExpanded.value.has(key)) {
    items.push({ label: 'Hide peers', icon: 'pi pi-minus', command: () => collapse(key) })
  }
  const host = graph.value.hosts.get(key)
  if (host?.nodeId && host.nodeId !== nodeId.value) {
    if (items.length) items.push({ separator: true })
    items.push({
      label: 'Open node',
      icon: 'pi pi-server',
      command: () => router.push(objectTarget({ id: host.nodeId, class: 'Node' })),
    })
  }
  menuItems.value = items
  if (items.length) menu.value.show(menuAnchorEvent(event))
}

const mapRef = ref(null)

const refreshSignal = inject('viewRefreshSignal', null)
if (refreshSignal) {
  watch(refreshSignal, () => {
    records.refetch()
    peers.refetch()
  })
}
</script>

<template>
  <div class="conversation-map-view">
    <div class="conversation-map-view__toolbar">
      <span class="conversation-map-view__label" aria-hidden="true">Observation point</span>
      <Select
        :model-value="selectedInstance"
        :options="recordOptions"
        option-label="label"
        option-value="value"
        size="small"
        aria-label="Observation point"
        :disabled="recordOptions.length < 2"
        @update:model-value="onRecordChange"
      />
      <Button
        label="Reset"
        icon="pi pi-replay"
        size="small"
        severity="secondary"
        text
        :disabled="!rootKey"
        @click="reset"
      />
      <Button
        label="Fit"
        icon="pi pi-expand"
        size="small"
        severity="secondary"
        text
        :disabled="!rootKey"
        @click="mapRef?.fit()"
      />
      <i
        v-if="peers.isFetching.value"
        class="pi pi-spin pi-spinner conversation-map-view__busy"
        aria-hidden="true"
      />
    </div>
    <QueryErrorState
      v-if="records.isError.value"
      :error="records.error.value"
      @retry="records.refetch()"
    />
    <LoadingState v-else-if="!records.data.value || (rootKey == null && recordRows.length)" />
    <p v-else-if="!recordRows.length" class="conversation-map-view__message">
      No observation point sees this node.
    </p>
    <TrafficConversationMap
      v-else
      ref="mapRef"
      class="conversation-map-view__map"
      :graph="graph"
      :root-key="rootKey"
      :expanded-keys="expandedSet"
      @toggle="toggle"
      @menu="showMenu"
    />
    <p class="conversation-map-view__hint">
      Double-click a host to show or hide its peers, right-click for more actions. Arrows point
      from client to server.
    </p>
    <ContextMenu ref="menu" :model="menuItems" />
  </div>
</template>

<style scoped>
.conversation-map-view {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  height: 100%;
  min-height: 0;
  padding: 0.75rem 1rem;
}

.conversation-map-view__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
}

.conversation-map-view__label {
  font-size: 0.875rem;
}

.conversation-map-view__busy {
  color: var(--p-text-muted-color);
}

.conversation-map-view__map {
  flex: 1;
  border: 1px solid var(--p-content-border-color);
  border-radius: var(--p-border-radius-md, 6px);
}

.conversation-map-view__message {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0;
  color: var(--p-text-muted-color);
}

.conversation-map-view__hint {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--p-text-muted-color);
}
</style>
