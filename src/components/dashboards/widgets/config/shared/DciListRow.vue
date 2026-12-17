<script setup>
import { computed } from 'vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import ColorPicker from 'primevue/colorpicker'
import { useDciCurrentValues, useDciTableValue } from '@/queries/useObjectQueries'
import { isTemplateDci } from '@/utils/templateDci'
import { dataColumnNames, rowInstances } from '@/utils/tableData'

// A component per row so each can hold its own current-values query (hooks cannot be created
// per item in a v-for).
const props = defineProps({
  entry: { type: Object, required: true },
  /** The palette color charts give this row when it has no color of its own. */
  autoColor: { type: String, required: true },
})

const emit = defineEmits(['update', 'remove'])

// Template entries name the DCI by pattern; authoring patterns is legacy-only, so the row shows
// it read-only and keeps the entry intact on save.
const isTemplate = computed(() => isTemplateDci(props.entry))
const templateLabel = computed(() => {
  const { dciName, dciDescription, dciTag } = props.entry
  return `Template: ${dciName || dciDescription || dciTag || '(no pattern)'}`
})

const nodeId = computed(() => (isTemplate.value ? null : (props.entry.nodeId ?? null)))
const { data: currentValues, isLoading } = useDciCurrentValues(nodeId)

const dciOptions = computed(() =>
  (currentValues.value?.values ?? []).map((v) => ({
    label: `${v.description} (#${v.id})`,
    value: Number(v.id),
    isTable: v.isTable === true,
  })),
)

// ChartDciConfig type 2: one cell of a table DCI, named by data column and row instance.
const TABLE_ENTRY = 2

const selectedDci = computed({
  get: () => props.entry.dciId ?? null,
  set: (dciId) => {
    const match = (currentValues.value?.values ?? []).find((v) => Number(v.id) === dciId)
    // A cell the entry named belonged to the DCI it named before.
    const patch = { dciId, type: match?.isTable ? TABLE_ENTRY : 1, column: '', instance: '' }
    if (!props.entry.name && match?.description) patch.name = match.description
    emit('update', patch)
  },
})

const isTableEntry = computed(() => !isTemplate.value && props.entry.type === TABLE_ENTRY)
const { data: tableValue, isLoading: isTableLoading } = useDciTableValue(
  nodeId,
  () => props.entry.dciId,
  { enabled: isTableEntry },
)
// Choices from the last collected table; legacy takes free text, so other values can be typed.
const columnOptions = computed(() => dataColumnNames(tableValue.value?.table))
const instanceOptions = computed(() => [...new Set(rowInstances(tableValue.value?.table))])

const isAutoColor = computed(() => !props.entry.color)

// PrimeVue ColorPicker works with the hex digits only, and draws null as red.
const colorValue = computed({
  get: () => (props.entry.color ?? props.autoColor).replace(/^#/, ''),
  set: (v) => emit('update', { color: '#' + String(v).replace(/^#/, '') }),
})

const nodeLabel = computed(() => {
  if (isTemplate.value) return 'Context object'
  return props.entry.nodeName ? `${props.entry.nodeName}` : `Node #${props.entry.nodeId}`
})
</script>

<template>
  <div class="dci-row">
    <span class="dci-row-node" :title="nodeLabel">{{ nodeLabel }}</span>
    <span v-if="isTemplate" class="dci-row-template" :title="templateLabel">
      {{ templateLabel }}
    </span>
    <Select
      v-if="!isTemplate"
      v-model="selectedDci"
      :options="dciOptions"
      option-label="label"
      option-value="value"
      :loading="isLoading"
      :placeholder="isLoading ? 'Loading DCIs…' : 'Select DCI'"
      filter
      size="small"
      class="dci-row-select"
    >
      <template #option="{ option }">
        <i v-if="option.isTable" class="pi pi-table dci-row-table-icon" aria-hidden="true" />
        {{ option.label }}
      </template>
    </Select>
    <InputText
      :model-value="entry.name"
      size="small"
      placeholder="Display name"
      class="dci-row-name"
      @update:model-value="emit('update', { name: $event })"
    />
    <div class="dci-row-color">
      <ColorPicker
        v-model="colorValue"
        v-tooltip.top="isAutoColor ? 'Automatic color' : null"
        class="dci-row-color-swatch"
      />
      <span v-if="isAutoColor" class="dci-row-color-auto">Auto</span>
      <button
        v-else
        v-tooltip.top="'Use automatic color'"
        type="button"
        class="dci-row-color-reset"
        aria-label="Use automatic color"
        @click="emit('update', { color: null })"
      >
        <i class="pi pi-undo" aria-hidden="true" />
      </button>
    </div>
    <Button
      icon="pi pi-times"
      size="small"
      text
      severity="danger"
      @click="emit('remove')"
      aria-label="Remove data source"
    />
  </div>
  <div v-if="isTableEntry" class="dci-row dci-row--cell">
    <span class="dci-row-node dci-row-cell-label">Table cell</span>
    <Select
      :model-value="entry.column"
      :options="columnOptions"
      editable
      :loading="isTableLoading"
      :invalid="!entry.column"
      placeholder="Data column"
      aria-label="Data column"
      size="small"
      class="dci-row-select"
      @update:model-value="emit('update', { column: $event ?? '' })"
    />
    <Select
      :model-value="entry.instance"
      :options="instanceOptions"
      editable
      :loading="isTableLoading"
      :invalid="!entry.instance"
      placeholder="Instance"
      aria-label="Instance"
      size="small"
      class="dci-row-name"
      @update:model-value="emit('update', { instance: $event ?? '' })"
    />
    <span class="dci-row-cell-end" />
  </div>
</template>

<style scoped>
.dci-row {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.25rem 0;
}

.dci-row--cell {
  padding-top: 0;
}

.dci-row-cell-label {
  padding-left: 0.75rem;
  color: var(--p-text-muted-color);
}

/* Holds the color box and remove button's width, so the cell fields line up under the row. */
.dci-row-cell-end {
  width: calc(4.75rem + 0.375rem + var(--p-button-sm-icon-only-width, 2rem));
  flex-shrink: 0;
}

.dci-row-table-icon {
  margin-right: 0.375rem;
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
}

.dci-row-node {
  width: 7rem;
  flex-shrink: 0;
  font-size: 0.8125rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dci-row-template {
  flex: 1.4;
  min-width: 0;
  font-size: 0.8125rem;
  font-style: italic;
  color: var(--p-text-muted-color);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dci-row-select {
  flex: 1.4;
  min-width: 0;
}

.dci-row-name {
  flex: 1;
  min-width: 0;
}

/* Drawn as an input box, so it lines up with the fields beside it; same width in both states. */
.dci-row-color {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  align-self: stretch;
  width: 4.75rem;
  flex-shrink: 0;
  padding: 0 0.25rem 0 0.3125rem;
  border: 1px solid var(--p-inputtext-border-color);
  border-radius: var(--p-inputtext-border-radius);
  background: var(--p-inputtext-background);
  transition: border-color 0.15s;
}

.dci-row-color:hover {
  border-color: var(--p-inputtext-hover-border-color);
}

.dci-row-color:focus-within {
  border-color: var(--p-inputtext-focus-border-color);
}

.dci-row-color-swatch :deep(.p-colorpicker-preview) {
  width: 1.25rem;
  height: 1.25rem;
  border: 1px solid var(--p-surface-border);
  border-radius: calc(var(--p-inputtext-border-radius) - 2px);
  cursor: pointer;
}

.dci-row-color-auto {
  font-size: 0.8125rem;
  color: var(--p-text-muted-color);
}

.dci-row-color-reset {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.5rem;
  height: 1.5rem;
  margin-left: auto;
  padding: 0;
  border: none;
  border-radius: var(--p-inputtext-border-radius);
  background: transparent;
  color: var(--p-text-muted-color);
  cursor: pointer;
}

.dci-row-color-reset:hover {
  background: var(--p-content-hover-background);
  color: var(--p-text-color);
}

.dci-row-color-reset:focus-visible {
  outline: var(--p-focus-ring-width) solid var(--p-focus-ring-color);
}

.dci-row-color-reset .pi {
  font-size: 0.75rem;
}
</style>
