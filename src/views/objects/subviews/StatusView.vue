<script setup>
import { computed, inject, ref, watch } from 'vue'
import { useToast } from 'primevue/usetoast'
import { renderCommentsMarkdown } from '@/utils/commentsUtils'
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import InfoCard from '@/components/objects/InfoCard.vue'
import LastValuesCard from '@/components/objects/LastValuesCard.vue'
import ObjectHealthStrip from '@/components/objects/ObjectHealthStrip.vue'
import ZoneValue from '@/components/objects/ZoneValue.vue'
import RefetchIndicator from '@/components/common/RefetchIndicator.vue'
import QueryErrorState from '@/components/common/QueryErrorState.vue'
import AppLink from '@/components/common/AppLink.vue'
import IdentifierText from '@/components/common/IdentifierText.vue'
import { useIcmpStatistics, useObject, useZones } from '@/queries/useObjectQueries'
import { useZoningEnabled } from '@/queries/useServerQueries'
import { useObjectCategories } from '@/queries/useObjectCategoryQueries'
import {
  isNodeLike,
  formatIpAddress,
  getCapabilityEntries,
  formatSnmpVersion,
} from '@/utils/objectUtils'
import { formatDateTime } from '@/utils/timeFormat'
import {
  capabilityGroups,
  deviceBackupRows,
  icmpChips,
  inventoryFields as nodeInventoryFields,
  locationFields,
  timeZoneText,
} from '@/utils/objectOverview'
import { useServerComponents } from '@/composables/useServerComponents'
import { SERVER_COMPONENTS } from '@/config/serverComponents'
import { objectTarget } from '@/utils/routeTargets'
import { objectZone } from '@/utils/zoneDisplay'

const props = defineProps({
  object: {
    type: Object,
    required: true,
  },
})

const toast = useToast()

const objectId = computed(() => props.object?.id)
const { data: currentObject, isLoading, isFetching, isError, error, refetch } = useObject(objectId)

const refreshSignal = inject('viewRefreshSignal', null)
if (refreshSignal) watch(refreshSignal, () => refetch())

const details = computed(() => currentObject.value ?? props.object)
const isNode = computed(() => isNodeLike(details.value?.class))
const ip = computed(() => formatIpAddress(details.value?.ipAddress))
const allCapabilities = computed(() => getCapabilityEntries(details.value?.capabilities))
const activeCapabilities = computed(() => allCapabilities.value.filter((c) => c.active))
const inactiveCount = computed(() => allCapabilities.value.length - activeCapabilities.value.length)
const showAllCapabilities = ref(false)
const capabilityGroupList = computed(() =>
  capabilityGroups(allCapabilities.value, { includeInactive: showAllCapabilities.value }),
)

// Categories are loaded app-wide for object icons. Legacy leaves the row out for an unknown id.
const { data: categories } = useObjectCategories()
const categoryName = computed(() => {
  const id = details.value?.category
  return id ? (categories.value?.find((c) => c.id === id)?.name ?? null) : null
})

const timeZoneSourceId = computed(() => details.value?.timeZoneSource || null)
const { data: timeZoneSource } = useObject(timeZoneSourceId)
const timeZone = computed(() => timeZoneText(details.value, timeZoneSource.value?.name ?? null))

const hasComments = computed(() => !!details.value?.comments?.trim())

const renderedComments = computed(() =>
  hasComments.value ? renderCommentsMarkdown(details.value.comments) : '',
)

const hasSnmp = computed(() => isNode.value && details.value?.capabilities?.isSnmp)

// The port rows collapse into one line: they are rarely read and never individually.
const portEntries = computed(() =>
  [
    { key: 'agent', label: 'Agent', port: details.value?.agentPort },
    { key: 'snmp', label: 'SNMP', port: details.value?.snmpPort },
    { key: 'ssh', label: 'SSH', port: details.value?.ssh?.port },
  ].filter((p) => p.port),
)

// As legacy: only with zoning on, zone 0 included. Node-like objects show it in Communications,
// a subnet or wireless domain in Identity.
const zoningEnabled = useZoningEnabled()
const zones = useZones({ enabled: zoningEnabled })
const zone = computed(() => {
  if (!zoningEnabled.value) return null
  return objectZone(details.value, new Map(zones.value.map((z) => [z.uin, z])))
})
const identityZone = computed(() => (isNode.value ? null : zone.value))
const communicationsZone = computed(() => (isNode.value ? zone.value : null))
const ownZoneUin = computed(() =>
  details.value?.class === 'Zone' ? (details.value.uin ?? null) : null,
)

// Not `details`: the tree row lacks `icmpStatistics` and would read as an older server's node.
const { statistics: icmpStatistics, isLoading: icmpLoading } = useIcmpStatistics(currentObject)
const pingChips = computed(() => icmpChips(icmpStatistics.value))

const hasCommunications = computed(
  () =>
    isNode.value &&
    (details.value?.primaryName ||
      ip.value ||
      portEntries.value.length ||
      communicationsZone.value ||
      pingChips.value.length),
)

// Legacy Overview "Asset". Only an object other than an asset can be linked to one.
const assetId = computed(() =>
  details.value?.class !== 'Asset' && details.value?.assetId ? details.value.assetId : null,
)
const { data: linkedAsset } = useObject(assetId)

// Legacy names the rack only when the placement container is one.
const rackId = computed(() => details.value?.physicalPlacement?.containerId || null)
const { data: rack } = useObject(rackId)
const locationRows = computed(() => locationFields(details.value, { rack: rack.value }))

const inventoryFields = computed(() => nodeInventoryFields(details.value))

const hasInventory = computed(() => isNode.value && inventoryFields.value.length > 0)

// As legacy: on every node once the server runs device backup, "Registered: No" included.
const { has: hasServerComponent } = useServerComponents()
const backupRows = computed(() =>
  details.value?.class === 'Node' && hasServerComponent(SERVER_COMPONENTS.DEVICE_BACKUP)
    ? deviceBackupRows(details.value)
    : [],
)
const backupSummary = computed(
  () => backupRows.value.find((row) => row.key === 'status')?.value ?? '',
)

const identitySummary = computed(() =>
  [details.value?.id != null ? `#${details.value.id}` : null, details.value?.class]
    .filter(Boolean)
    .join('  /  '),
)

const communicationsSummary = computed(() => details.value?.primaryName || ip.value || '')

const inventorySummary = computed(() =>
  [details.value?.type, details.value?.driverName].filter(Boolean).join('  /  '),
)

const capabilitiesSummary = computed(
  () => `${activeCapabilities.value.length} of ${allCapabilities.value.length} active`,
)

const commentsSummary = computed(() => {
  const text = details.value?.comments?.trim().replace(/\s+/g, ' ') ?? ''
  return text.length > 70 ? `${text.slice(0, 70)}...` : text
})

function copyGuid() {
  const guid = details.value?.guid
  if (!guid) return
  navigator.clipboard.writeText(guid).then(() => {
    toast.add({ severity: 'success', summary: 'Copied', detail: 'GUID copied.', life: 2000 })
  })
}
</script>

<template>
  <div class="status-view" style="position: relative">
    <RefetchIndicator :is-fetching="isFetching && !isLoading" />

    <template v-if="isLoading && !currentObject">
      <Skeleton height="3rem" class="strip-skeleton" />
      <div class="card-grid compact">
        <Skeleton height="10rem" />
        <Skeleton height="10rem" />
      </div>
    </template>

    <QueryErrorState v-else-if="isError && !currentObject" :error="error" @retry="refetch" />

    <template v-else>
      <ObjectHealthStrip :object="details" />

      <div class="card-grid compact">
        <InfoCard
          title="Identity"
          icon="pi pi-id-card"
          :summary="identitySummary"
          persist-key="status.identity"
        >
          <dl class="info-list">
            <div class="info-row">
              <dt>Object ID</dt>
              <dd>{{ details.id }}</dd>
            </div>
            <div class="info-row">
              <dt>Class</dt>
              <dd>{{ details.class }}</dd>
            </div>
            <div v-if="details.alias" class="info-row">
              <dt>Alias</dt>
              <dd>{{ details.alias }}</dd>
            </div>
            <div v-if="details.creationTime" class="info-row">
              <dt>Created</dt>
              <dd>{{ formatDateTime(details.creationTime) }}</dd>
            </div>
            <div v-if="categoryName" class="info-row">
              <dt>Category</dt>
              <dd>{{ categoryName }}</dd>
            </div>
            <div v-if="timeZone" class="info-row">
              <dt>Time Zone</dt>
              <dd>{{ timeZone }}</dd>
            </div>
            <div v-if="identityZone" class="info-row">
              <dt>Zone</dt>
              <dd><ZoneValue :value="identityZone" /></dd>
            </div>
            <div v-if="ownZoneUin != null" class="info-row">
              <dt>Zone UIN</dt>
              <dd>{{ ownZoneUin }}</dd>
            </div>
            <div v-if="linkedAsset" class="info-row">
              <dt>Asset</dt>
              <dd>
                <AppLink :to="objectTarget(linkedAsset)">{{ linkedAsset.name }}</AppLink>
              </dd>
            </div>
          </dl>
          <!-- Location rides in Identity: both are short, and alone they left empty cards. -->
          <section v-if="locationRows.length" class="identity-location">
            <h3 class="identity-location-heading">
              <i class="pi pi-map-marker" aria-hidden="true" />
              Location
            </h3>
            <dl class="info-list">
              <div v-for="row in locationRows" :key="row.key" class="info-row">
                <dt>{{ row.label }}</dt>
                <dd :class="{ monospace: row.monospace }">
                  <AppLink v-if="row.target" :to="objectTarget(row.target)">{{
                    row.value
                  }}</AppLink>
                  <template v-else>{{ row.value }}</template>
                </dd>
              </div>
            </dl>
          </section>
          <div v-if="details.guid" class="guid-footnote">
            <span class="guid-label">GUID</span>
            <span v-tooltip.top="details.guid" class="monospace guid-value">
              {{ details.guid }}
            </span>
            <Button
              v-tooltip.top="'Copy GUID'"
              icon="pi pi-copy"
              text
              rounded
              severity="secondary"
              size="small"
              aria-label="Copy GUID"
              class="guid-copy"
              @click="copyGuid"
            />
          </div>
        </InfoCard>

        <!-- Node-like only -->
        <InfoCard
          v-if="hasCommunications"
          title="Communications"
          icon="pi pi-sitemap"
          :summary="communicationsSummary"
          persist-key="status.communications"
        >
          <dl class="info-list">
            <div v-if="details.primaryName" class="info-row">
              <dt>Primary Name</dt>
              <dd><IdentifierText :value="details.primaryName" /></dd>
            </div>
            <div v-if="ip" class="info-row">
              <dt>IP Address</dt>
              <dd class="monospace">{{ ip }}</dd>
            </div>
            <div v-if="communicationsZone" class="info-row">
              <dt>Zone</dt>
              <dd><ZoneValue :value="communicationsZone" /></dd>
            </div>
            <div v-if="portEntries.length" class="info-row">
              <dt>Ports</dt>
              <dd class="port-chips">
                <span v-for="entry in portEntries" :key="entry.key" class="port-chip">
                  <span class="port-chip-name">{{ entry.label }}</span>
                  <span class="port-chip-value">{{ entry.port }}</span>
                </span>
              </dd>
            </div>
            <!-- Reserved while it loads, so the rows below do not jump. -->
            <div v-if="icmpLoading || pingChips.length" class="info-row">
              <dt>Ping</dt>
              <dd v-if="icmpLoading"><Skeleton width="9rem" height="1.25rem" /></dd>
              <dd v-else class="port-chips">
                <span v-for="chip in pingChips" :key="chip.key" class="port-chip">
                  <span class="port-chip-name">{{ chip.label }}</span>
                  <span
                    class="port-chip-value"
                    :class="chip.tone && `port-chip-value--${chip.tone}`"
                    >{{ chip.value }}</span
                  >
                </span>
              </dd>
            </div>
            <div v-if="hasSnmp && details.snmpVersion" class="info-row">
              <dt>SNMP Version</dt>
              <dd>{{ formatSnmpVersion(details.snmpVersion) }}</dd>
            </div>
          </dl>
        </InfoCard>

        <!-- Node-like only -->
        <InfoCard
          v-if="hasInventory"
          title="Inventory"
          icon="pi pi-box"
          :summary="inventorySummary"
          persist-key="status.inventory"
        >
          <dl class="info-list">
            <div v-for="field in inventoryFields" :key="field.key" class="info-row">
              <dt>{{ field.label }}</dt>
              <dd
                v-if="field.wrap === 'none'"
                v-tooltip.top="field.value"
                class="info-value--one-line"
                :class="{ monospace: field.monospace }"
              >
                {{ field.value }}
              </dd>
              <dd v-else :class="{ monospace: field.monospace }">
                <IdentifierText v-if="field.wrap === 'dots'" :value="field.value" />
                <template v-else>{{ field.value }}</template>
              </dd>
            </div>
          </dl>
        </InfoCard>

        <InfoCard
          v-if="backupRows.length"
          title="Device Backup"
          icon="pi pi-history"
          :summary="backupSummary"
          persist-key="status.deviceBackup"
        >
          <dl class="info-list">
            <div v-for="row in backupRows" :key="row.key" class="info-row">
              <dt>{{ row.label }}</dt>
              <dd :class="{ 'info-value--danger': row.tone === 'danger' }">{{ row.value }}</dd>
            </div>
          </dl>
        </InfoCard>
      </div>

      <div class="card-grid full">
        <LastValuesCard :object="details" />

        <InfoCard
          v-if="isNode && allCapabilities.length"
          title="Capabilities"
          icon="pi pi-list-check"
          :summary="capabilitiesSummary"
          persist-key="status.capabilities"
        >
          <dl v-if="capabilityGroupList.length" class="capability-groups">
            <div v-for="group in capabilityGroupList" :key="group.key" class="capability-group">
              <dt>{{ group.label }}</dt>
              <dd class="tag-grid">
                <span
                  v-for="cap in group.items"
                  :key="cap.key"
                  class="capability-chip"
                  :class="{ 'capability-chip--inactive': !cap.active }"
                  >{{ cap.label }}</span
                >
              </dd>
            </div>
          </dl>
          <div v-else class="empty-note">None active</div>
          <button
            v-if="inactiveCount"
            type="button"
            class="capabilities-toggle"
            @click="showAllCapabilities = !showAllCapabilities"
          >
            {{ showAllCapabilities ? 'Hide' : 'Show' }} inactive ({{ inactiveCount }})
          </button>
        </InfoCard>

        <InfoCard
          v-if="hasComments"
          title="Comments"
          icon="pi pi-comment"
          :summary="commentsSummary"
          persist-key="status.comments"
        >
          <div class="comments-content" v-html="renderedComments" />
        </InfoCard>
      </div>
    </template>
  </div>
</template>

<style scoped>
.status-view {
  padding: 1rem;
  /* Past this the label/value columns just drift apart on ultra-wide monitors. */
  max-width: 1600px;
}

.strip-skeleton {
  margin-bottom: 0.75rem;
}

.card-grid {
  display: grid;
  gap: 0.75rem;
  /* Expanded cards share a row height; collapsed cards opt out via `align-self: start`
     (InfoCard.vue) to stay slim bars. */
  align-items: stretch;
}

/* min(): a pane narrower than one card shrinks the card instead of scrolling sideways. */
.card-grid.compact {
  grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr));
  margin-bottom: 0.75rem;
}

.card-grid.full {
  grid-template-columns: 1fr;
}

.info-list {
  container: info-list / inline-size;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0;
}

.info-row {
  display: grid;
  /* minmax(0, 1fr): an auto minimum would let an unbreakable value (an SNMP OID) widen the
     row past the card. */
  grid-template-columns: minmax(6.5rem, 9rem) minmax(0, 1fr);
  gap: 0.75rem;
  align-items: baseline;
  padding: 0.375rem 0;
  border-bottom: 1px solid var(--p-surface-border);
}

.info-row:last-child {
  border-bottom: none;
}

/* Label above its value once the value column would get under about 7rem. */
@container info-list (width < 16rem) {
  .info-row {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.125rem;
  }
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

/* :deep: links sit inside child components (ZoneValue), and must outrank AppLink's inherit. */
.info-row dd :deep(a) {
  color: var(--p-primary-color);
}

.info-row dd :deep(a:hover) {
  text-decoration: underline;
}

.monospace {
  font-family: var(--font-mono);
  font-size: 0.8125rem;
}

.info-value--one-line {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.identity-location {
  margin-top: 0.5rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--p-surface-border);
}

.identity-location-heading {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  margin: 0 0 0.125rem;
  font-size: 0.6875rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--p-text-muted-color);
}

.identity-location-heading .pi {
  font-size: 0.75rem;
  color: var(--p-primary-color);
}

.guid-footnote {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  margin-top: 0.5rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--p-surface-border);
  color: var(--p-text-muted-color);
}

.guid-label {
  font-size: 0.6875rem;
  text-transform: uppercase;
  letter-spacing: 0.02em;
}

/* A GUID never fits a quarter-width card; it truncates, with the full value on hover and on
   the copy button. */
.guid-value {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.guid-copy {
  flex-shrink: 0;
  width: 1.5rem;
  height: 1.5rem;
}

.port-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
}

.port-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 0.375rem;
  padding: 0.0625rem 0.4375rem;
  border-radius: 4px;
  background: var(--p-surface-100);
}

.port-chip-name {
  font-size: 0.6875rem;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--p-text-muted-color);
}

.port-chip-value {
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  font-weight: 600;
}

html.app-dark .port-chip {
  background: var(--p-surface-800);
}

.port-chip-value--warn {
  color: var(--p-orange-500);
}

.info-value--danger {
  color: var(--p-red-500);
}

.port-chip-value--danger {
  color: var(--p-red-500);
}

.tag-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
}

.empty-note {
  font-size: 0.8125rem;
  color: var(--p-text-muted-color);
}

.capabilities-toggle {
  display: inline-block;
  margin-top: 0.5rem;
  padding: 0;
  border: none;
  background: none;
  font-size: 0.75rem;
  color: var(--p-primary-color);
  cursor: pointer;
}

.capabilities-toggle:hover {
  text-decoration: underline;
}

.capability-groups {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.capability-group {
  display: grid;
  grid-template-columns: minmax(6.5rem, 9rem) minmax(0, 1fr);
  gap: 0.75rem;
  align-items: baseline;
}

.capability-group dt {
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
  text-transform: uppercase;
  letter-spacing: 0.02em;
}

.capability-group dd {
  margin: 0;
}

/* Neutral, not green: a capability is not a health state. */
.capability-chip {
  padding: 0.0625rem 0.5rem;
  border: 1px solid transparent;
  border-radius: 4px;
  background: var(--p-surface-100);
  font-size: 0.8125rem;
  font-weight: 500;
  white-space: nowrap;
}

html.app-dark .capability-chip {
  background: var(--p-surface-800);
}

.capability-chip--inactive {
  border-color: var(--p-surface-border);
  border-style: dashed;
  background: transparent;
  color: var(--p-text-muted-color);
  font-weight: 400;
}

html.app-dark .capability-chip--inactive {
  background: transparent;
}

.comments-content {
  font-size: 0.875rem;
  line-height: 1.6;
}
</style>
