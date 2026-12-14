<script setup>
import Button from 'primevue/button'
import ToolbarButton from '@/components/common/ToolbarButton.vue'
import Menu from 'primevue/menu'
import Select from 'primevue/select'
import { computed, ref } from 'vue'
import MapObjectSearch from '@/components/network-maps/MapObjectSearch.vue'
import { MAP_TYPE_LABELS } from '@/utils/networkMapUtils'
import { useRouter } from 'vue-router'
import { logTarget } from '@/utils/routeTargets'

const props = defineProps({
  mapData: { type: Object, default: null },
  isFetching: { type: Boolean, default: false },
  searchTerm: { type: String, default: '' },
  /** Entries from `mapObjectEntries`: what the canvas draws. */
  objects: { type: Array, default: () => [] },
  /** False for demo maps, which cannot be saved. */
  editable: { type: Boolean, default: false },
  /** False on the geographical canvas, where objects sit at their geolocation. */
  layoutTools: { type: Boolean, default: true },
  editMode: { type: Boolean, default: false },
  exportingSvg: { type: Boolean, default: false },
  /** The server stores layers, or the map has some: the Layers panel can open. */
  layersAvailable: { type: Boolean, default: false },
  layersOpen: { type: Boolean, default: false },
  hiddenLayerCount: { type: Number, default: 0 },
})

const emit = defineEmits([
  'refresh',
  'export-svg',
  'apply-layout',
  'open-tools-panel',
  'update:searchTerm',
  'open-map-settings',
  'toggle-layers',
  'focus-object',
])

const LAYOUT_OPTIONS = [
  { label: 'Manual', value: 'manual' },
  { label: 'Spring', value: 'spring' },
  { label: 'Horizontal Tree', value: 'htree' },
  { label: 'Vertical Tree', value: 'vtree' },
  { label: 'Radial', value: 'radial' },
]

const router = useRouter()
const selectedLayout = ref('manual')

const toolsMenuRef = ref(null)
const TOOLS_MENU_ITEMS = computed(() => [
  { label: 'Polls', icon: 'pi pi-chart-line', command: () => emit('open-tools-panel', 'polls') },
  {
    label: 'Execute Script',
    icon: 'pi pi-code',
    command: () => emit('open-tools-panel', 'script'),
  },
  {
    label: 'Audit Log',
    icon: 'pi pi-list',
    command: () => router.push(auditTarget.value),
  },
])

const auditTarget = computed(() =>
  logTarget('AuditLog', {
    object: String(props.mapData?.id ?? ''),
    objectName: props.mapData?.name ?? '',
    t: 'last30d',
  }),
)

function toggleToolsMenu(event) {
  toolsMenuRef.value?.toggle(event)
}
</script>

<template>
  <div class="network-map-toolbar">
    <div class="toolbar-left">
      <span v-if="mapData" class="map-type-badge">
        {{ MAP_TYPE_LABELS[mapData.mapType] ?? 'Map' }}
      </span>
      <span v-if="isFetching" class="refetch-indicator">
        <i class="pi pi-spin pi-spinner" />
        Refreshing...
      </span>
    </div>
    <div v-if="layoutTools" class="toolbar-center">
      <Select
        v-model="selectedLayout"
        :options="LAYOUT_OPTIONS"
        option-label="label"
        option-value="value"
        size="small"
        class="layout-select"
      />
      <Button
        :label="editMode ? 'Apply' : 'Preview'"
        size="small"
        severity="secondary"
        :disabled="selectedLayout === 'manual'"
        v-tooltip.bottom="
          editMode
            ? 'Apply this layout to the draft'
            : 'Rearranges only your view — the saved map is unchanged'
        "
        @click="emit('apply-layout', selectedLayout)"
      />
    </div>
    <div class="toolbar-right">
      <MapObjectSearch
        :search-term="searchTerm"
        :objects="objects"
        @update:search-term="emit('update:searchTerm', $event)"
        @focus-object="emit('focus-object', $event)"
      />
      <div class="toolbar-tool-divider" />
      <ToolbarButton
        v-if="layersAvailable"
        :label="hiddenLayerCount ? `Layers (${hiddenLayerCount} hidden)` : 'Layers'"
        icon="pi pi-clone"
        size="small"
        severity="secondary"
        text
        class="layers-button"
        :class="{ 'layers-button--open': layersOpen }"
        :aria-pressed="layersOpen"
        @click="emit('toggle-layers')"
      />
      <ToolbarButton
        label="Tools"
        icon="pi pi-wrench"
        size="small"
        severity="secondary"
        text
        :disabled="!mapData"
        @click="toggleToolsMenu"
      />
      <Menu ref="toolsMenuRef" :model="TOOLS_MENU_ITEMS" :popup="true" />
      <Button
        v-if="layoutTools"
        icon="pi pi-download"
        size="small"
        severity="secondary"
        text
        rounded
        :loading="exportingSvg"
        :disabled="!mapData || isFetching || editMode || exportingSvg"
        v-tooltip.bottom="'Export full map as SVG'"
        aria-label="Export full map as SVG"
        @click="emit('export-svg')"
      />
      <Button
        v-if="editable"
        icon="pi pi-cog"
        size="small"
        severity="secondary"
        text
        rounded
        v-tooltip.bottom="'Map properties'"
        aria-label="Map properties"
        @click="emit('open-map-settings')"
      />
      <Button
        icon="pi pi-refresh"
        size="small"
        severity="secondary"
        text
        rounded
        v-tooltip.bottom="'Refresh'"
        aria-label="Refresh"
        @click="emit('refresh')"
      />
    </div>
  </div>
</template>

<style scoped>
.network-map-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  padding: 0.375rem 0.75rem;
  border-bottom: 1px solid var(--p-surface-border);
  background: var(--p-surface-card);
  gap: 0.5rem;
  flex-shrink: 0;
}

.toolbar-left {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex: 1;
}

.toolbar-center {
  display: flex;
  align-items: center;
  gap: 0.375rem;
}

.toolbar-right {
  display: flex;
  align-items: center;
  gap: 0.125rem;
  /* Never squeezed: the group moves to a row of its own instead. */
  flex: 1 0 auto;
  justify-content: flex-end;
}

.toolbar-tool-divider {
  width: 1px;
  height: 1.25rem;
  background: var(--p-surface-border);
  margin: 0 0.25rem;
  flex-shrink: 0;
}

.layout-select {
  width: 140px;
}

.layers-button {
  flex-shrink: 0;
}

.layers-button--open {
  background: var(--p-highlight-background);
  color: var(--p-highlight-color);
}

.map-type-badge {
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
  background: var(--p-surface-ground);
  border: 1px solid var(--p-surface-border);
  border-radius: 4px;
  padding: 0.125rem 0.5rem;
  font-weight: 500;
}

.refetch-indicator {
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
  display: flex;
  align-items: center;
  gap: 0.375rem;
}
</style>
