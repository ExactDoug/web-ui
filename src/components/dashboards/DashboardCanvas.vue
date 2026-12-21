<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, shallowReactive } from 'vue'
import { GridLayout, GridItem } from 'grid-layout-plus'
import Button from 'primevue/button'
import FullScreenButton from '@/components/common/FullScreenButton.vue'
import ToolbarButton from '@/components/common/ToolbarButton.vue'
import DashboardWidget from './DashboardWidget.vue'
import DashboardEmptyState from './DashboardEmptyState.vue'
import WidgetPropertiesDialog from './WidgetPropertiesDialog.vue'
import {
  widgetsToLayout,
  mergeLayout,
  computeRowTracks,
  hasContentSizedRows,
  grabsVerticalSpace,
  COLLAPSED_ROW,
} from '@/utils/dashboardUtils'
import { createWidget, updateWidgetConfig } from '@/utils/dashboardAdapters'
import { compactLayout } from '@/utils/dashboardGridEngine'
import { fitsContentOf, getTypeDef, preferredHeightOf } from '@/utils/dashboardElements'
import { getAddableTypeGroups } from './widgetRegistry'
import { provideEmbedGuard } from './widgets/embeddedDashboardContext'
import { provideDashboardContext, useDashboardContext } from '@/composables/useDashboardContext'
import { useDashboardGridEditor } from '@/composables/useDashboardGridEditor'
import { useLayout } from '@/composables/useLayout'
import { useFlipAnimation } from '@/composables/useFlipAnimation'
import { provideWheelZoomGate } from '@/composables/useWheelZoomGate'

const ADDABLE_TYPE_GROUPS = getAddableTypeGroups()

// true: edit with grid-layout-plus again, for comparison. It has one row height for the whole
// board, so the rows even out while editing (reflowNotice).
const EDIT_WITH_GRID_LAYOUT_PLUS = false

const props = defineProps({
  dashboard: { type: Object, required: true },
  editMode: { type: Boolean, default: false },
  embedded: { type: Boolean, default: false },
  /** Legacy "context" object; null inherits the enclosing dashboard's. */
  contextObjectId: { type: Number, default: null },
})

const { isFullScreen } = useLayout()

// Lets nested Embedded Dashboard widgets detect a self-reference or cycle.
provideEmbedGuard(props.dashboard?.id ?? null)

// Read before providing: `inject` sees only the parent's provides, so an embedded canvas
// without its own context gets the parent's.
const parentContext = useDashboardContext()
provideDashboardContext({
  dashboardId: () => props.dashboard?.id ?? null,
  contextObjectId: () => props.contextObjectId ?? parentContext.contextObjectId.value,
  contentSizedRows: () => props.dashboard?.scrollable === true && isStaticLayout.value,
})

const emit = defineEmits([
  'save',
  'discard',
  'refresh',
  'update:editMode',
  'open-properties',
  'open-tools-panel',
])

const localLayout = ref([])
const localWidgets = ref([])

watch(
  () => props.dashboard,
  (dash) => {
    if (!dash) return
    localWidgets.value = dash.widgets.map((w) => ({ ...w }))
    localLayout.value = widgetsToLayout(localWidgets.value)
  },
  { immediate: true },
)

function onLayoutUpdated(newLayout) {
  localWidgets.value = mergeLayout(localWidgets.value, newLayout)
  localLayout.value = newLayout
}

const staticGridRef = ref(null)
const { flip } = useFlipAnimation(staticGridRef)

function commitLayout(next) {
  localLayout.value = next
  localWidgets.value = mergeLayout(localWidgets.value, next)
}

/** Closes the gaps an addition or a removal leaves, as grid-layout-plus does on every change. */
function relayout() {
  commitLayout(compactLayout(widgetsToLayout(localWidgets.value)))
}

const showAddPanel = ref(false)

function addWidget(type) {
  const maxY = localWidgets.value.reduce((acc, w) => Math.max(acc, w.y + w.h), 0)
  const widget = createWidget(type, maxY)
  flip(() => {
    localWidgets.value = [...localWidgets.value, widget]
    relayout()
  })
  showAddPanel.value = false
}

function addWidgetFromEmptyState(type) {
  if (!props.editMode) emit('update:editMode', true)
  addWidget(type)
}

function removeWidget(widgetId) {
  flip(() => {
    localWidgets.value = localWidgets.value.filter((w) => String(w.id) !== String(widgetId))
    relayout()
  })
}

const editingWidgetId = ref(null)

const editingWidget = computed(() =>
  editingWidgetId.value
    ? (localWidgets.value.find((w) => String(w.id) === String(editingWidgetId.value)) ?? null)
    : null,
)

function openWidgetSettings(widgetId) {
  editingWidgetId.value = widgetId
}

/** A widget's own controls changed its config while editing (see useWidgetEditing). */
function handleWidgetConfigPatch(widgetId, patch) {
  localWidgets.value = localWidgets.value.map((w) =>
    String(w.id) === String(widgetId)
      ? updateWidgetConfig(w, { config: { ...w.config, ...patch } })
      : w,
  )
}

// Legacy has no drag resize: wherever an element does not fill, its height is its heightHint
// (its preferred height without one), so a resize sets the hint or the element snaps back.
function onWidgetResized(widgetId, height) {
  const widget = localWidgets.value.find((w) => String(w.id) === widgetId)
  if (!widget || (!props.dashboard?.scrollable && grabsVerticalSpace(widget))) return
  localWidgets.value = localWidgets.value.map((w) =>
    w === widget ? updateWidgetConfig(w, { layout: { heightHint: height } }) : w,
  )
}

function handleWidgetConfigSave(payload) {
  localWidgets.value = localWidgets.value.map((w) =>
    String(w.id) === String(editingWidgetId.value) ? updateWidgetConfig(w, payload) : w,
  )
  editingWidgetId.value = null
}

function handleSave() {
  emit('save', localWidgets.value)
}

function handleDiscard() {
  localWidgets.value = props.dashboard.widgets.map((w) => ({ ...w }))
  localLayout.value = widgetsToLayout(localWidgets.value)
  emit('discard')
}

const cols = computed(() => props.dashboard?.cols ?? 12)

// Rows stretch to fill the available area.

const GRID_MARGIN = 8 // must match :margin="[8, 8]" in template
const MIN_ROW_HEIGHT = 60

const gridAreaRef = ref(null)
const gridAreaHeight = ref(0)
const gridAreaWidth = ref(0)

let resizeObserver = null

onMounted(() => {
  // The content box: the area's padding is already out.
  resizeObserver = new ResizeObserver((entries) => {
    gridAreaHeight.value = entries[0].contentRect.height
    gridAreaWidth.value = entries[0].contentRect.width
  })
  if (gridAreaRef.value) resizeObserver.observe(gridAreaRef.value)
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  clearTimeout(settleTimer)
})

const numRows = computed(() => {
  if (!localLayout.value.length) return 1
  return Math.max(...localLayout.value.map((item) => item.y + item.h))
})

// Fills the grid area exactly before the MIN_ROW_HEIGHT floor; null until measured.
// numRows * (rowHeight + GRID_MARGIN) = availableHeight
const fitRowHeight = computed(() => {
  if (gridAreaHeight.value <= 0) return null
  return Math.floor(gridAreaHeight.value / numRows.value) - GRID_MARGIN
})

const rowHeight = computed(() => {
  if (props.dashboard?.scrollable) return props.dashboard?.rowHeight ?? 80
  if (fitRowHeight.value === null) return props.dashboard?.rowHeight ?? 80
  return Math.max(MIN_ROW_HEIGHT, fitRowHeight.value)
})

const widgetMap = computed(() =>
  Object.fromEntries(localWidgets.value.map((w) => [String(w.id), w])),
)

// Below this width, widgets stack in one column (view mode only; editing needs the grid).

const NARROW_BREAKPOINT = 700

const isNarrowScreen = computed(
  () => !props.editMode && gridAreaWidth.value > 0 && gridAreaWidth.value < NARROW_BREAKPOINT,
)

const areaScrolls = computed(
  () => !!props.dashboard?.scrollable || isNarrowScreen.value || props.editMode,
)

provideWheelZoomGate(areaScrolls)

// Card heights that show a widget's content whole, from the widgets that have one (status map).
const naturalHeights = shallowReactive(new Map())

function onNaturalHeight(widgetId, px) {
  if (px > 0) naturalHeights.set(String(widgetId), px)
  else naturalHeights.delete(String(widgetId))
}

/** As in legacy: at least the element's preferred height, more when its content needs it. */
function preferredHeight(widget) {
  return Math.max(preferredHeightOf(widget), naturalHeights.get(String(widget.id)) ?? 0)
}

// Legacy order: the narrow-screen height hint, then the height hint, then the preferred height.
function narrowTrack(widget) {
  const layout = widget.raw?.layout ?? {}
  const hint = [layout.narrowScreenHeightHint, layout.heightHint].find((h) => Number(h) > 0)
  if (hint) return `${Number(hint)}px`
  if (isInlineWidget(widget)) return 'auto'
  const preferred = preferredHeight(widget)
  return fitsContentOf(widget) ? `minmax(${preferred}px, auto)` : `${preferred}px`
}

const narrowWidgets = computed(() =>
  localWidgets.value
    .filter((w) => w.raw?.layout?.showInNarrowScreenMode !== false)
    .map((w) => ({ widget: w, order: w.raw?.layout?.narrowScreenOrder ?? 255 }))
    .sort((a, b) => a.order - b.order),
)

const narrowStackStyle = computed(() => ({
  gridTemplateRows: narrowWidgets.value.map(({ widget }) => narrowTrack(widget)).join(' '),
}))

// A plain CSS grid sizes each row on its own, as legacy does; grid-layout-plus has one uniform
// rowHeight and would stretch non-grabbing elements such as a title label. Edit mode draws the
// same grid, so a board looks the same while it is edited.
const isStaticLayout = computed(
  () => !isNarrowScreen.value && !(props.editMode && EDIT_WITH_GRID_LAYOUT_PLUS),
)

const isInlineWidget = (widget) => getTypeDef(widget.type).inline === true

const rowTracks = computed(() =>
  computeRowTracks(localWidgets.value, isInlineWidget, {
    scrollable: props.dashboard?.scrollable === true,
    preferredHeight,
    fitsContent: fitsContentOf,
    availableHeight: gridAreaHeight.value,
    editing: props.editMode,
  }),
)

const {
  active: activeItem,
  box: activeBox,
  frozenTracks,
  startDrag,
  startResize,
} = useDashboardGridEditor({
  grid: staticGridRef,
  scroller: gridAreaRef,
  layout: localLayout,
  cols,
  gap: GRID_MARGIN,
  flip,
  onCommit: commitLayout,
  onResize: onWidgetResized,
})

const staticGridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${cols.value}, minmax(0, 1fr))`,
  gridTemplateRows: (frozenTracks.value ?? rowTracks.value)
    .filter((track) => track !== COLLAPSED_ROW)
    .join(' '),
  gap: `${GRID_MARGIN}px`,
  // Non-scrollable boards fill the area so the 1fr rows have a definite height to share.
  height: props.dashboard?.scrollable ? undefined : '100%',
}))

const layoutById = computed(() => new Map(localLayout.value.map((item) => [item.i, item])))

// A filling row the other rows squeezed out is dropped, gap and all, as legacy draws over it.
// Grid line index per row, -1 for a dropped one; null when every row is drawn.
const drawnRowIndex = computed(() => {
  if (!rowTracks.value.includes(COLLAPSED_ROW)) return null
  let next = 0
  return rowTracks.value.map((track) => (track === COLLAPSED_ROW ? -1 : next++))
})

/** null when none of the item's rows is drawn. */
function gridRowOf(item) {
  const index = drawnRowIndex.value
  if (!index) return `${item.y + 1} / span ${item.h}`
  const drawn = index.slice(item.y, item.y + item.h).filter((i) => i >= 0)
  return drawn.length ? `${drawn[0] + 1} / span ${drawn.length}` : null
}

const drawnWidgets = computed(() =>
  drawnRowIndex.value
    ? localWidgets.value.filter((w) => gridRowOf(layoutById.value.get(String(w.id)) ?? w))
    : localWidgets.value,
)

function cellStyle(item) {
  return {
    gridColumn: `${item.x + 1} / span ${item.w}`,
    gridRow: gridRowOf(item),
  }
}

function staticItemStyle(widget) {
  const id = String(widget.id)
  const box = activeItem.value?.id === id ? activeBox.value : null
  // Out of the grid while it follows the pointer; its cell is the placeholder.
  if (box) {
    return {
      position: 'absolute',
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
    }
  }
  return cellStyle(layoutById.value.get(id) ?? widget)
}

function itemStateClass(widget) {
  if (activeItem.value?.id !== String(widget.id)) return null
  return activeItem.value.kind === 'drag' ? 'is-dragging' : 'is-resizing'
}

const placeholderStyle = computed(() => {
  const item = activeItem.value && layoutById.value.get(activeItem.value.id)
  return item ? cellStyle(item) : null
})

const NOT_A_DRAG = 'button, a, input, select, textarea'

function onItemPointerDown(event, widgetId) {
  if (!props.editMode) return
  const target = event.target
  if (!target.closest?.('.drag-handle') || target.closest(NOT_A_DRAG)) return
  startDrag(event, String(widgetId))
}

// Only boards that actually reflow: when every element grabs vertical space, both engines agree.
const reflowNotice = computed(
  () =>
    EDIT_WITH_GRID_LAYOUT_PLUS &&
    props.editMode &&
    !isNarrowScreen.value &&
    hasContentSizedRows(rowTracks.value),
)

// Edit mode always scrolls, or a widget grown past the fold would hide its own resize handle.
const overflowNotice = computed(
  () =>
    props.editMode &&
    !props.dashboard?.scrollable &&
    fitRowHeight.value !== null &&
    fitRowHeight.value < MIN_ROW_HEIGHT,
)

// Only on a user's mode switch, not on first render or between dashboards.
const SETTLE_MS = 200
const modeSwitching = ref(false)
let settleTimer = null

watch(
  () => props.editMode,
  (editing) => {
    // A panel left open in view mode would add widgets that cannot be saved.
    if (!editing) showAddPanel.value = false
    // Editing starts from a compacted board, as with grid-layout-plus. The slide also covers the
    // rows the edit chrome resizes and a discard putting widgets back.
    flip(() => {
      if (editing) relayout()
    })
    modeSwitching.value = true
    clearTimeout(settleTimer)
    settleTimer = setTimeout(() => {
      modeSwitching.value = false
    }, SETTLE_MS)
  },
)
</script>

<template>
  <div class="dashboard-canvas">
    <div v-if="!embedded && (!isFullScreen || editMode)" class="canvas-toolbar">
      <span class="dashboard-name">{{ dashboard.name }}</span>
      <div class="toolbar-spacer" />

      <template v-if="editMode">
        <ToolbarButton
          label="Add Widget"
          icon="pi pi-plus"
          size="small"
          severity="secondary"
          @click="showAddPanel = !showAddPanel"
        />
        <Button label="Save" icon="pi pi-check" size="small" @click="handleSave" />
        <ToolbarButton
          label="Discard"
          icon="pi pi-times"
          size="small"
          text
          severity="secondary"
          @click="handleDiscard"
        />
      </template>
      <template v-else>
        <ToolbarButton
          label="Edit"
          icon="pi pi-pencil"
          size="small"
          severity="secondary"
          @click="emit('update:editMode', true)"
        />
      </template>
      <Button
        icon="pi pi-cog"
        size="small"
        severity="secondary"
        text
        v-tooltip.bottom="'Dashboard Properties'"
        aria-label="Dashboard Properties"
        @click="emit('open-properties')"
      />
      <div class="toolbar-tool-divider" />
      <Button
        icon="pi pi-chart-line"
        size="small"
        severity="secondary"
        text
        v-tooltip.bottom="'Polls'"
        aria-label="Polls"
        @click="emit('open-tools-panel', 'polls')"
      />
      <Button
        icon="pi pi-code"
        size="small"
        severity="secondary"
        text
        v-tooltip.bottom="'Execute Script'"
        aria-label="Execute Script"
        @click="emit('open-tools-panel', 'script')"
      />
      <Button
        icon="pi pi-list"
        size="small"
        severity="secondary"
        text
        v-tooltip.bottom="'Logs'"
        aria-label="Logs"
        @click="emit('open-tools-panel', 'logs')"
      />
      <div class="toolbar-tool-divider" />
      <Button
        icon="pi pi-refresh"
        size="small"
        severity="secondary"
        text
        v-tooltip.bottom="'Refresh'"
        aria-label="Refresh"
        @click="emit('refresh')"
      />
      <FullScreenButton />
    </div>

    <div v-if="reflowNotice" class="reflow-notice">
      <i class="pi pi-info-circle" />
      <span>
        Rows are evenly sized while editing. The saved dashboard sizes each row to its content, so
        heights change again when you leave edit mode.
      </span>
    </div>

    <div v-if="overflowNotice" class="reflow-notice overflow-notice">
      <i class="pi pi-exclamation-triangle" />
      <span>
        This dashboard is taller than the screen, so widgets below the fold are cut off when
        viewing. Shrink them, or turn on Scrollable Content in Properties &gt; Elements.
      </span>
    </div>

    <Transition name="add-panel">
      <div v-if="showAddPanel" class="add-widget-panel">
        <div class="add-panel-header">
          <span class="add-panel-title">Add Widget</span>
          <button class="add-panel-close" @click="showAddPanel = false">
            <i class="pi pi-times" />
          </button>
        </div>
        <div v-for="group in ADDABLE_TYPE_GROUPS" :key="group.group" class="add-widget-group">
          <span class="add-group-label">{{ group.group }}</span>
          <button
            v-for="t in group.types"
            :key="t.key"
            class="add-widget-btn"
            @click="addWidget(t.key)"
          >
            <i :class="t.icon" />
            {{ t.label }}
          </button>
        </div>
      </div>
    </Transition>

    <div
      ref="gridAreaRef"
      class="grid-area"
      :class="{ 'grid-area--scrollable': areaScrolls, 'grid-area--embedded': embedded }"
    >
      <DashboardEmptyState v-if="!localWidgets.length" @add="addWidgetFromEmptyState" />

      <div v-else-if="isNarrowScreen" class="narrow-stack" :style="narrowStackStyle">
        <div v-for="{ widget } in narrowWidgets" :key="widget.id" class="narrow-item">
          <DashboardWidget :widget="widget" :edit-mode="false" @natural-height="onNaturalHeight" />
        </div>
      </div>

      <!-- CSS grid with per-row heights, in both modes (see isStaticLayout) -->
      <div
        v-else-if="isStaticLayout"
        ref="staticGridRef"
        class="static-grid"
        :class="{
          'grid-settle': modeSwitching && EDIT_WITH_GRID_LAYOUT_PLUS,
          'static-grid--editing': editMode,
          'static-grid--busy': activeItem,
        }"
        :style="staticGridStyle"
      >
        <div
          v-for="w in drawnWidgets"
          :key="w.id"
          class="static-grid-item"
          :class="itemStateClass(w)"
          :data-flip-key="w.id"
          :style="staticItemStyle(w)"
          @pointerdown="onItemPointerDown($event, w.id)"
        >
          <DashboardWidget
            :widget="w"
            :edit-mode="editMode"
            @remove="removeWidget"
            @settings="openWidgetSettings"
            @update-config="handleWidgetConfigPatch"
            @natural-height="onNaturalHeight"
          />
          <span
            v-if="editMode"
            class="grid-item-resizer"
            @pointerdown.stop="startResize($event, String(w.id))"
          />
        </div>
        <div
          v-if="placeholderStyle"
          class="grid-placeholder"
          data-flip-key="__placeholder"
          data-flip-duration="100"
          :style="placeholderStyle"
        />
      </div>

      <!-- Only with EDIT_WITH_GRID_LAYOUT_PLUS -->
      <GridLayout
        v-else
        :class="{ 'grid-settle': modeSwitching }"
        v-model:layout="localLayout"
        :col-num="cols"
        :row-height="rowHeight"
        :is-draggable="editMode"
        :is-resizable="editMode"
        :margin="[8, 8]"
        :use-css-transforms="true"
        @layout-updated="onLayoutUpdated"
      >
        <GridItem
          v-for="item in localLayout"
          :key="item.i"
          :i="item.i"
          :x="item.x"
          :y="item.y"
          :w="item.w"
          :h="item.h"
          :drag-allow-from="editMode ? '.drag-handle' : undefined"
        >
          <DashboardWidget
            v-if="widgetMap[item.i]"
            :widget="widgetMap[item.i]"
            :edit-mode="editMode"
            @remove="removeWidget"
            @settings="openWidgetSettings"
            @update-config="handleWidgetConfigPatch"
          />
        </GridItem>
      </GridLayout>
    </div>

    <!-- Inside the root: a second root node would drop the class an embedding widget sets. -->
    <WidgetPropertiesDialog
      v-if="!embedded"
      :visible="!!editingWidgetId"
      :widget="editingWidget"
      @update:visible="
        (v) => {
          if (!v) editingWidgetId = null
        }
      "
      @save="handleWidgetConfigSave"
    />
  </div>
</template>

<style scoped>
.dashboard-canvas {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.canvas-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  padding: 0.4rem 0.75rem;
  border-bottom: 1px solid var(--p-surface-border);
  background: var(--p-surface-ground);
  flex-shrink: 0;
}

.dashboard-name {
  font-size: 0.9375rem;
  font-weight: 600;
  color: var(--p-text-color);
}

.toolbar-spacer {
  flex: 1;
}

.toolbar-tool-divider {
  width: 1px;
  height: 1.25rem;
  background: var(--p-surface-border);
  margin: 0 0.125rem;
  flex-shrink: 0;
}

.add-widget-panel {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.5rem 0.75rem;
  border-bottom: 1px solid var(--p-surface-border);
  background: color-mix(in srgb, var(--p-primary-color) 5%, var(--p-surface-ground));
  flex-shrink: 0;
  max-height: 40%;
  overflow-y: auto;
}

.add-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.add-panel-title {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--p-text-muted-color);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.add-widget-group {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.add-group-label {
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--p-text-muted-color);
  width: 4.5rem;
  flex-shrink: 0;
  text-align: right;
  padding-right: 0.25rem;
}

.add-widget-btn {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.25rem 0.6rem;
  border: 1px solid var(--p-surface-border);
  border-radius: 5px;
  background: var(--p-surface-card);
  color: var(--p-text-color);
  font-size: 0.8125rem;
  cursor: pointer;
  transition:
    border-color 0.15s,
    background 0.15s;
  font-family: inherit;
}

.add-widget-btn:hover {
  border-color: var(--p-primary-color);
  background: color-mix(in srgb, var(--p-primary-color) 8%, var(--p-surface-card));
  color: var(--p-primary-color);
}

.add-widget-btn i {
  font-size: 0.8125rem;
}

.add-panel-close {
  display: flex;
  align-items: center;
  padding: 0.25rem;
  border: none;
  background: none;
  color: var(--p-text-muted-color);
  cursor: pointer;
  border-radius: 4px;
}

.add-panel-close:hover {
  color: var(--p-text-color);
  background: var(--p-surface-hover);
}

.add-panel-enter-active,
.add-panel-leave-active {
  transition:
    opacity 0.15s,
    transform 0.15s;
}

.add-panel-enter-from,
.add-panel-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.grid-area {
  flex: 1;
  overflow: hidden;
  padding: 0.5rem;
}

.grid-area--scrollable {
  overflow-y: auto;
}

/* Its cards line up with the enclosing board's; the embedding element draws no frame. */
.grid-area--embedded {
  padding: 0;
}

.reflow-notice {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.4rem 0.75rem;
  border-bottom: 1px solid var(--p-surface-border);
  background: color-mix(in srgb, var(--p-primary-color) 6%, var(--p-surface-ground));
  color: var(--p-text-muted-color);
  font-size: 0.75rem;
  flex-shrink: 0;
}

.reflow-notice .pi {
  font-size: 0.8125rem;
  color: var(--p-primary-color);
  flex-shrink: 0;
}

.overflow-notice {
  background: color-mix(in srgb, var(--p-yellow-500) 8%, var(--p-surface-ground));
}

.overflow-notice .pi {
  color: var(--p-yellow-600);
}

/* The incoming layout engine mounts fresh; fading it in makes the row change read as
   deliberate rather than as a flicker. */
.grid-settle {
  animation: grid-settle 200ms ease-out;
}

@keyframes grid-settle {
  from {
    opacity: 0.4;
  }
  to {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .grid-settle {
    animation: none;
  }
}

.static-grid {
  position: relative;
  display: grid;
  width: 100%;
}

.static-grid-item {
  position: relative;
  /* Grid items default to min-height:auto, letting a chart push a row past its track. */
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

/* The widget clips its own content; the item lets the edit-mode outline show. */
.static-grid--editing .static-grid-item {
  overflow: visible;
}

.static-grid--busy {
  user-select: none;
}

.static-grid-item.is-dragging {
  z-index: 3;
  cursor: grabbing;
}

.static-grid-item.is-resizing {
  z-index: 3;
  opacity: 0.6;
}

/* Placeholder and resize corner as grid-layout-plus draws them. */
.grid-placeholder {
  z-index: 2;
  background: color-mix(in srgb, var(--p-primary-color) 20%, transparent);
  border: 2px dashed var(--p-primary-color);
  border-radius: 8px;
  opacity: 0.2;
  pointer-events: none;
}

.grid-item-resizer {
  position: absolute;
  right: 0;
  bottom: 0;
  z-index: 3;
  width: 10px;
  height: 10px;
  cursor: se-resize;
  touch-action: none;
}

.grid-item-resizer::before {
  position: absolute;
  inset: 0 3px 3px 0;
  content: '';
  border-right: 2px solid var(--p-text-color);
  border-bottom: 2px solid var(--p-text-color);
}

.static-grid--editing :deep(.drag-handle) {
  touch-action: none;
  user-select: none;
}

.narrow-stack {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.5rem;
}

.narrow-item {
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

:deep(.vgl-item--placeholder) {
  background: color-mix(in srgb, var(--p-primary-color) 20%, transparent) !important;
  border: 2px dashed var(--p-primary-color) !important;
  border-radius: 8px;
  z-index: 2;
}

:deep(.vgl-item) {
  touch-action: none;
}
</style>
