<script setup>
import { computed, inject, ref, watch } from 'vue'
import InfoCard from '@/components/objects/InfoCard.vue'
import EllipsisText from '@/components/common/EllipsisText.vue'
import StatusIcon from '@/components/common/StatusIcon.vue'
import { useDciCurrentValues } from '@/queries/useObjectQueries'
import { useDciValueMapping } from '@/queries/useMappingTableQueries'
import { DCI_TARGET_CLASSES } from '@/utils/objectUtils'
import { lastValueRow, overviewDciValues } from '@/utils/dciOverview'

/**
 * Legacy overview "Last Values": the DCIs marked "Show in object overview". Renders nothing when
 * none are, or while they load.
 */
const props = defineProps({
  object: { type: Object, required: true },
})

// As often as the legacy overview re-reads them.
const REFRESH_MS = 30_000
// Past this many the card lists the first ones and offers the rest.
const SHORT_LIST = 24

const isTarget = computed(
  () => props.object?.class !== 'Template' && DCI_TARGET_CLASSES.has(props.object?.class),
)

// The whole list: the server cannot filter by flag. Data Collection reads the same cache.
const { data, refetch } = useDciCurrentValues(() => props.object?.id, {
  enabled: isTarget,
  refetchInterval: REFRESH_MS,
})

const refreshSignal = inject('viewRefreshSignal', null)
if (refreshSignal) {
  watch(refreshSignal, () => {
    if (isTarget.value) refetch()
  })
}

const values = computed(() => overviewDciValues(data.value?.values))
const { mappedValue } = useDciValueMapping(values)
const rows = computed(() => values.value.map((dci) => lastValueRow(dci, mappedValue(dci))))

const showAll = ref(false)
const shownRows = computed(() => (showAll.value ? rows.value : rows.value.slice(0, SHORT_LIST)))

function errorIcon(error) {
  return error.severity === 'warn' ? 'pi-exclamation-triangle' : 'pi-times-circle'
}

const summary = computed(() => `${rows.value.length} value${rows.value.length === 1 ? '' : 's'}`)
</script>

<template>
  <InfoCard
    v-if="isTarget && rows.length"
    title="Last Values"
    icon="pi pi-chart-line"
    :summary="summary"
    persist-key="status.lastValues"
  >
    <dl class="last-values">
      <div v-for="row in shownRows" :key="row.id" class="last-value">
        <dt><EllipsisText :text="row.description" /></dt>
        <dd
          v-tooltip.top="row.tooltip"
          class="last-value-value"
          :class="{
            'last-value-value--empty': row.empty,
            [`last-value-value--${row.error?.severity}`]: !!row.error,
          }"
        >
          <i v-if="row.error" :class="['pi', errorIcon(row.error)]" aria-hidden="true" />
          <StatusIcon v-else-if="row.severity != null" :status="row.severity" />
          <span class="last-value-text">{{ row.text }}</span>
        </dd>
      </div>
    </dl>
    <button
      v-if="rows.length > SHORT_LIST"
      type="button"
      class="last-values-toggle"
      @click="showAll = !showAll"
    >
      {{ showAll ? 'Show fewer' : `Show all (${rows.length})` }}
    </button>
  </InfoCard>
</template>

<style scoped>
/* Columns fill top to bottom, so the alphabetical order reads down each column. */
.last-values {
  list-style: none;
  margin: 0;
  padding: 0;
  columns: 20rem;
  column-gap: 2rem;
}

.last-value {
  break-inside: avoid;
  display: grid;
  /* The name keeps at least 40%; a long value shortens instead of widening the column. */
  grid-template-columns: minmax(40%, 1fr) minmax(0, max-content);
  gap: 0.75rem;
  align-items: baseline;
  padding: 0.375rem 0;
  border-bottom: 1px solid var(--p-surface-border);
}

.last-value dt {
  min-width: 0;
  font-size: 0.8125rem;
  color: var(--p-text-muted-color);
}

.last-value-value {
  margin: 0;
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.375rem;
  min-width: 0;
  max-width: 16rem;
  font-size: 0.875rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.last-value-text {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.last-value-value--empty {
  color: var(--p-text-muted-color);
}

.last-value-value--error {
  color: var(--p-red-400);
}

.last-value-value--warn {
  color: var(--p-yellow-600);
}

.last-values-toggle {
  display: inline-block;
  margin-top: 0.5rem;
  padding: 0;
  border: none;
  background: none;
  font-size: 0.75rem;
  color: var(--p-primary-color);
  cursor: pointer;
}

.last-values-toggle:hover {
  text-decoration: underline;
}
</style>
