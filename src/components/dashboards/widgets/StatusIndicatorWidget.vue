<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useDciValues, useObjectsByIds } from '@/queries/useObjectQueries'
import { getStatusInfo } from '@/utils/objectUtils'
import { objectTarget } from '@/utils/routeTargets'
import { useNavTarget } from '@/composables/useNavTarget'
import { useDashboardContext, useDashboardDelegate } from '@/composables/useDashboardContext'
import { useWidgetActive } from '@/composables/useWidgetActive'
import { resolveContextObjectId } from '@/utils/dashboardContext'

// Legacy single-object configs are normalized into a one-element list by the registry's fromApi.
const props = defineProps({
  widget: { type: Object, required: true },
})

const router = useRouter()
const { navBindings } = useNavTarget()

const cfg = computed(() => props.widget.config ?? {})
const { contextObjectId } = useDashboardContext()
const delegate = useDashboardDelegate()
const active = useWidgetActive()

// StatusIndicatorConfig element types. DCI templates and scripts are not drawn yet.
const OBJECT = 0
const DCI = 1
const STATUS_NORMAL = 0
const STATUS_CRITICAL = 4
const STATUS_UNKNOWN = 5

// An element whose context sentinel resolves to nothing is left out.
const elements = computed(() =>
  (cfg.value.elements ?? [])
    .map((e) => ({
      ...e,
      type: e.type ?? OBJECT,
      objectId: resolveContextObjectId(e.objectId, contextObjectId.value),
    }))
    .filter((e) => e.objectId && (e.type === OBJECT || (e.type === DCI && e.dciId))),
)

const objectIds = computed(() =>
  elements.value.filter((e) => e.type === OBJECT).map((e) => e.objectId),
)
// Users who may open the dashboard but not read an object get its summary through the dashboard.
const { objectsById } = useObjectsByIds(objectIds, { delegate })

const dciItems = computed(() =>
  elements.value
    .filter((e) => e.type === DCI)
    .map((e) => ({ objectId: e.objectId, dciId: e.dciId })),
)
// Legacy refreshes every 15 seconds and reads the values through the dashboard.
const dciValues = useDciValues(dciItems, {
  delegate,
  enabled: active,
  refetchInterval: 15000,
  priority: 'background',
})

function elementState(element) {
  if (element.type === DCI) {
    const value = dciValues.valueOf({ objectId: element.objectId, dciId: element.dciId })
    if (!value) return { status: STATUS_UNKNOWN, name: `DCI ${element.dciId}` }
    return {
      // Legacy: the active threshold's severity, Normal without one.
      status: value.hasActiveThreshold ? (value.threshold?.currentSeverity ?? 0) : STATUS_NORMAL,
      name: value.description || value.name,
    }
  }
  const object = objectsById.value.get(element.objectId)
  return {
    status: object?.status ?? STATUS_UNKNOWN,
    name: object?.name ?? `Object ${element.objectId}`,
  }
}

// Legacy shapes: 0 circle, 1 rectangle, 2 rounded rectangle
const shapeClass = computed(
  () => ({ 0: 'shape-circle', 1: 'shape-rect', 2: 'shape-rounded' })[cfg.value.shape ?? 0],
)
// Legacy label placement: 0 none, 1 inside, 2 outside
const labelMode = computed(() => ({ 1: 'inside', 2: 'outside' })[cfg.value.labelType] ?? 'none')

const cells = computed(() =>
  elements.value.map((element) => {
    const { status, name } = elementState(element)
    const info = getStatusInfo(status)
    // Compressed range (legacy default): Normal stays, anything else shows as Critical.
    const shown = cfg.value.fullColorRange
      ? info
      : getStatusInfo(status === STATUS_NORMAL ? STATUS_NORMAL : STATUS_CRITICAL)
    return {
      element,
      label: element.label || name,
      statusLabel: info.label,
      color: shown.color,
      onFillColor: shown.onFillColor,
      drillDownObjectId: element.drillDownObjectId || 0,
    }
  }),
)

const gridCols = computed(() => Math.max(1, cfg.value.numColumns ?? 1))

function cellTarget(cell) {
  if (!cell.drillDownObjectId) return null
  return objectTarget({ id: cell.drillDownObjectId }, undefined, { perspective: 'infrastructure' })
}

function handleCellClick(cell) {
  const target = cellTarget(cell)
  if (target) router.push(target)
}
</script>

<template>
  <div class="status-indicator-widget">
    <div v-if="!cells.length" class="si-unconfigured">
      <i class="pi pi-circle-fill" />
      <span>No objects configured</span>
    </div>
    <div v-else class="si-grid" :style="{ '--si-cols': gridCols }">
      <div
        v-for="(cell, i) in cells"
        :key="i"
        class="si-cell"
        :class="[`si-cell--label-${labelMode}`, { 'si-cell--clickable': cell.drillDownObjectId }]"
        :title="`${cell.label}: ${cell.statusLabel}`"
        v-bind="navBindings(cellTarget(cell), () => handleCellClick(cell))"
      >
        <div class="si-shape" :class="shapeClass" :style="{ background: cell.color }">
          <span
            v-if="labelMode === 'inside'"
            class="si-label si-label--inside"
            :style="{ color: cell.onFillColor }"
            >{{ cell.label }}</span
          >
        </div>
        <span v-if="labelMode === 'outside'" class="si-label">{{ cell.label }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Legacy geometry (AbstractStatusIndicatorElement): 36 px items in equal columns, 16 px apart. */
.status-indicator-widget {
  height: 100%;
  min-height: 0;
  padding: 0.75rem;
  overflow: auto;
}

.si-grid {
  display: grid;
  grid-template-columns: repeat(var(--si-cols, 1), minmax(0, 1fr));
  align-content: start;
  gap: 1rem;
}

.si-cell {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  height: 36px;
  min-width: 0;
}

.si-cell--label-none {
  justify-content: center;
}

.si-cell--clickable {
  cursor: pointer;
}

.si-shape {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  min-width: 0;
  transition: background 0.3s ease;
}

.si-cell--label-inside .si-shape {
  flex: 1;
}

/* A full-width circle is an ellipse, as legacy draws it. */
.shape-circle {
  border-radius: 50%;
}

.shape-rounded {
  border-radius: 4px;
}

.si-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.8125rem;
  font-weight: 700;
}

.si-label--inside {
  padding: 0 0.5rem;
}

.si-unconfigured {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  height: 100%;
  color: var(--p-text-muted-color);
  font-size: 0.8125rem;
}

.si-unconfigured i {
  font-size: 1.5rem;
  opacity: 0.3;
}
</style>
