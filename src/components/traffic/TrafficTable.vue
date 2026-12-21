<script setup>
/**
 * A table read live from the traffic analyzer, with the columns it sends. Volumes and rates are
 * shown with multipliers, a matched node links to it, and `NODE_ID` only serves that link.
 *
 * @event select {Object} row - a row was clicked
 * @event retry
 */
import { computed } from 'vue'
import AppTable from '@/components/common/AppTable.vue'
import AppLink from '@/components/common/AppLink.vue'
import { formatBps, formatBytes, formatCount } from '@/utils/trafficDisplay'
import { objectTarget } from '@/utils/routeTargets'

const props = defineProps({
  /** From `tableRecords`; null while not read. */
  records: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  error: { type: [Object, Error], default: null },
  sortField: { type: String, default: null },
  sortOrder: { type: Number, default: -1 },
  /** Columns not shown, in addition to `NODE_ID`. */
  hiddenColumns: { type: Array, default: () => [] },
  /** Row `id` drawn as selected. */
  selectedId: { type: String, default: null },
  /** Rows react to clicks. */
  selectable: { type: Boolean, default: false },
  emptyMessage: { type: String, default: 'No data' },
  storageKey: { type: String, default: null },
})

const emit = defineEmits(['select', 'retry'])

const hidden = computed(() => new Set(['NODE_ID', ...props.hiddenColumns]))

const columns = computed(() =>
  (props.records?.columns ?? [])
    .filter((c) => !hidden.value.has(c.name))
    .map((c) => ({
      id: c.name,
      field: c.name,
      label: c.label,
      sortable: true,
      width: c.numeric ? 110 : 170,
    })),
)

const numericColumns = computed(
  () => new Set((props.records?.columns ?? []).filter((c) => c.numeric).map((c) => c.name)),
)

function cellText(row, name) {
  const value = row[name]
  if (!numericColumns.value.has(name)) return value || '--'
  if (name.startsWith('BYTES')) return formatBytes(value)
  if (name === 'THROUGHPUT') return formatBps(value)
  return formatCount(value)
}

const rowClass = (row) => ({
  'traffic-row--selected': props.selectedId != null && row.id === props.selectedId,
  'traffic-row--clickable': props.selectable,
})

function onRowClick(row) {
  if (props.selectable) emit('select', row)
}
</script>

<template>
  <AppTable
    :columns="columns"
    :rows="records?.rows ?? []"
    :loading="loading && !records"
    :error="error"
    :sort-field="sortField"
    :sort-order="sortOrder"
    :row-class="rowClass"
    :storage-key="storageKey"
    resize-fit
    class="traffic-table"
    @row-click="onRowClick"
    @retry="emit('retry')"
  >
    <template #cell="{ col, row }">
      <AppLink
        v-if="col.id === 'NODE' && row.NODE_ID"
        :to="objectTarget({ id: row.NODE_ID, class: 'Node' })"
        class="traffic-table__link"
        @click.stop
        >{{ row.NODE || `[${row.NODE_ID}]` }}</AppLink
      >
      <span v-else :class="{ 'traffic-table__number': numericColumns.has(col.id) }">{{
        cellText(row, col.id)
      }}</span>
    </template>
    <template #empty>{{ emptyMessage }}</template>
  </AppTable>
</template>

<style scoped>
.traffic-table__link {
  color: var(--p-primary-color);
  text-decoration: none;
}

.traffic-table__link:hover {
  text-decoration: underline;
}

.traffic-table__number {
  font-variant-numeric: tabular-nums;
}

.traffic-table :deep(.traffic-row--clickable) {
  cursor: pointer;
}

.traffic-table :deep(.traffic-row--selected) {
  background: var(--p-highlight-background);
  color: var(--p-highlight-color);
}
</style>
