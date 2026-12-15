<script setup>
import { computed } from 'vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import ColorPicker from 'primevue/colorpicker'
import { useDciCurrentValues } from '@/queries/useObjectQueries'
import { isTemplateDci } from '@/utils/templateDci'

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
  (currentValues.value?.values ?? [])
    .filter((v) => !v.isTable) // a table DCI has no scalar value; the table widgets take those
    .map((v) => ({ label: `${v.description} (#${v.id})`, value: Number(v.id) })),
)

const selectedDci = computed({
  get: () => props.entry.dciId ?? null,
  set: (dciId) => {
    // The picker offers scalar DCIs only, so a table cell the entry named no longer applies.
    const patch = { dciId, type: 1, column: '', instance: '' }
    if (!props.entry.name) {
      const match = (currentValues.value?.values ?? []).find((v) => Number(v.id) === dciId)
      if (match?.description) patch.name = match.description
    }
    emit('update', patch)
  },
})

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
    />
    <InputText
      :model-value="entry.name"
      size="small"
      placeholder="Display name"
      class="dci-row-name"
      @update:model-value="emit('update', { name: $event })"
    />
    <div class="dci-row-color">
      <ColorPicker v-model="colorValue" v-tooltip.top="isAutoColor ? 'Automatic color' : null" />
      <span v-if="isAutoColor" class="dci-row-color-auto">auto</span>
      <Button
        v-else
        v-tooltip.top="'Use automatic color'"
        icon="pi pi-undo"
        size="small"
        text
        rounded
        severity="secondary"
        aria-label="Use automatic color"
        @click="emit('update', { color: null })"
      />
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
</template>

<style scoped>
.dci-row {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.25rem 0;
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

.dci-row-color {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  width: 4.25rem;
  flex-shrink: 0;
}

.dci-row-color-auto {
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
}
</style>
