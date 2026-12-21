<script setup>
/**
 * Largest conversations of an observation point on a ring of hosts, refreshed every 30 seconds.
 * Hosts can be hidden to make room for others; hidden hosts are forgotten with the point.
 */
import { computed, inject, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import Select from 'primevue/select'
import ContextMenu from 'primevue/contextmenu'
import InfoHint from '@/components/common/InfoHint.vue'
import LoadingState from '@/components/common/LoadingState.vue'
import TrafficConversationCircle from '@/components/traffic/TrafficConversationCircle.vue'
import { useObject } from '@/queries/useObjectQueries'
import { useTrafficTable } from '@/queries/useTrafficQueries'
import { userPrefs } from '@/utils/appStorage'
import { menuAnchorEvent } from '@/utils/menuAnchor'
import { objectTarget } from '@/utils/routeTargets'
import { observerHas } from '@/utils/trafficDisplay'
import { buildConversationModel } from '@/utils/trafficConversations'

const props = defineProps({
  object: { type: Object, required: true },
})

const REFRESH_INTERVAL = 30 * 1000
const MAX_CONVERSATIONS = 2500
const HOST_LIMITS = [50, 100, 200, 500]
const HOST_LIMIT_PREF = 'trafficConversations.hostLimit'

const router = useRouter()
const pointId = computed(() => props.object.id)
const { data: point } = useObject(pointId)
const { data: observer } = useObject(() => point.value?.observerId || null)
const supported = computed(() => observerHas(observer.value, 'pointConversations') !== false)

function loadHostLimit() {
  const stored = userPrefs.get(HOST_LIMIT_PREF, 100)
  return HOST_LIMITS.includes(stored) ? stored : 100
}

const hostLimit = ref(loadHostLimit())
watch(hostLimit, (value) => userPrefs.set(HOST_LIMIT_PREF, value))
watch(userPrefs.revision, () => {
  hostLimit.value = loadHostLimit()
})

const hostLimitOptions = HOST_LIMITS.map((n) => ({ label: `Top ${n}`, value: n }))

const tableName = computed(
  () => `Conversations(${Math.min(hostLimit.value * 5, MAX_CONVERSATIONS)})`,
)
const { data, isLoading, isError, error, refetch } = useTrafficTable(pointId, tableName, {
  enabled: supported,
  refetchInterval: REFRESH_INTERVAL,
})

const hiddenKeys = ref(new Set())
const selectedKey = ref(null)

watch(pointId, () => {
  hiddenKeys.value = new Set()
  selectedKey.value = null
})

const model = computed(() =>
  buildConversationModel(data.value?.rows ?? [], hostLimit.value, hiddenKeys.value),
)

// Host objects are rebuilt on every refresh; the selection is kept by key while shown.
watch(model, (m) => {
  if (selectedKey.value && !m.hosts.some((h) => h.key === selectedKey.value)) {
    selectedKey.value = null
  }
})

const selectedHost = computed(
  () => model.value.hosts.find((h) => h.key === selectedKey.value) ?? null,
)

const message = computed(() => {
  if (!supported.value) return 'Not supported by traffic analyzer'
  if (isError.value) {
    return `Cannot read conversations from traffic analyzer (${error.value?.message ?? 'error'})`
  }
  if (data.value && !model.value.conversations.length) return 'No active conversations'
  return null
})

const status = computed(() => {
  const m = model.value
  if (message.value || !m.totalHostCount) return ''
  let text = `Showing ${m.hosts.length} of ${m.totalHostCount} hosts (${Math.round(m.shownShare)}% of traffic)`
  if (m.hiddenHostCount) text += `, ${m.hiddenHostCount} hidden`
  return text
})

const circle = ref(null)

const info = computed(() =>
  selectedHost.value && circle.value
    ? circle.value.describeHost(selectedHost.value).join('  |  ')
    : 'Click a host to highlight its conversations, right-click for more actions',
)

function openNode(host) {
  if (host?.nodeId) router.push(objectTarget({ id: host.nodeId, class: 'Node' }))
}

const menu = ref(null)
const menuHost = ref(null)

const menuItems = computed(() => {
  const host = menuHost.value
  const items = []
  if (host) {
    items.push({
      label: 'Hide host',
      icon: 'pi pi-eye-slash',
      command: () => {
        hiddenKeys.value = new Set([...hiddenKeys.value, host.key])
      },
    })
    if (host.nodeId) {
      items.push({ separator: true })
      items.push({ label: 'Open node', icon: 'pi pi-server', command: () => openNode(host) })
      items.push({
        label: 'Conversation map',
        icon: 'app-icon-graph-star',
        command: () =>
          router.push(
            objectTarget({ id: host.nodeId, class: 'Node' }, 'conversationMap', {
              query: { point: String(pointId.value), host: host.key },
            }),
          ),
      })
    }
  }
  if (hiddenKeys.value.size) {
    if (items.length) items.push({ separator: true })
    items.push({
      label: 'Show all hidden hosts',
      icon: 'pi pi-eye',
      command: () => {
        hiddenKeys.value = new Set()
      },
    })
  }
  return items
})

function showMenu(event, host) {
  menuHost.value = host
  if (menuItems.value.length) menu.value.show(menuAnchorEvent(event))
}

const refreshSignal = inject('viewRefreshSignal', null)
if (refreshSignal) {
  watch(refreshSignal, () => {
    if (supported.value) refetch()
  })
}
</script>

<template>
  <div class="conversations">
    <div class="conversations__toolbar">
      <span class="conversations__label" aria-hidden="true">Hosts</span>
      <Select
        v-model="hostLimit"
        aria-label="Hosts"
        :options="hostLimitOptions"
        option-label="label"
        option-value="value"
        size="small"
      />
      <span v-if="status" class="conversations__status">
        {{ status }}
        <InfoHint
          text="Share of traffic is relative to the largest conversations read from the traffic analyzer, not to all traffic of the observation point."
          label="Share of traffic"
        />
      </span>
    </div>
    <p v-if="message" class="conversations__message">{{ message }}</p>
    <LoadingState v-else-if="isLoading && !data" class="conversations__message" />
    <TrafficConversationCircle
      v-else
      ref="circle"
      v-model:selected-key="selectedKey"
      class="conversations__circle"
      :model="model"
      @open="openNode"
      @menu="showMenu"
    />
    <p class="conversations__info">{{ info }}</p>
    <ContextMenu ref="menu" :model="menuItems" />
  </div>
</template>

<style scoped>
.conversations {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  height: 100%;
  min-height: 0;
  padding: 0.75rem 1rem;
}

.conversations__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
}

.conversations__label {
  font-size: 0.875rem;
}

.conversations__status {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  font-size: 0.8125rem;
  color: var(--p-text-muted-color);
}

.conversations__circle {
  flex: 1;
}

.conversations__message {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0;
  font-size: 0.875rem;
  color: var(--p-text-muted-color);
}

.conversations__info {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--p-text-muted-color);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
