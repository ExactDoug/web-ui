<script setup>
// Legend of the VLAN overlay. Clicking a VLAN fades everything it does not reach.
import { computed, ref, useId } from 'vue'
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import { useToast } from 'primevue/usetoast'
import NetworkMapPortVlansDialog from './NetworkMapPortVlansDialog.vue'
import { useMapPortVlans } from '@/composables/useMapPortVlans'

const props = defineProps({
  /** @type {import('vue').PropType<object>} from buildVlanOverlay() */
  overlay: { type: Object, required: true },
  /** Keeps the data and voice VLAN: the map or node shown. Null = they cannot be changed now. */
  objectId: { type: Number, default: null },
  focusedVlan: { type: Number, default: null },
  /** Draw ports with only the data and voice VLAN thin. */
  quietPorts: { type: Boolean, default: true },
  /** Mark the VLANs that are configured at one end of a link only. */
  endMarks: { type: Boolean, default: true },
  /** @type {import('vue').PropType<{ name: string, port: string, vlans: string }[] | null>} */
  linkDetails: { type: Array, default: null },
})

const emit = defineEmits(['update:focusedVlan', 'update:quietPorts', 'update:endMarks', 'close'])

const quietId = useId()
const marksId = useId()

const portVlans = computed(() => props.overlay.portVlans)
const roles = computed(() =>
  [
    ...portVlans.value.data.map((id) => ({ label: 'Data', id })),
    { label: 'Voice', id: portVlans.value.voice },
  ].filter((role) => role.id !== null),
)

const toast = useToast()
const dialogVisible = ref(false)
const { targets, currentTargetId, canReset, saving, save, reset } = useMapPortVlans(
  () => props.objectId,
)

async function store(action) {
  try {
    await action()
    dialogVisible.value = false
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Failed to save the data and voice VLAN',
      detail: err.message,
      life: 6000,
    })
  }
}

function toggleFocus(id) {
  emit('update:focusedVlan', props.focusedVlan === id ? null : id)
}
</script>

<template>
  <section class="vlan-panel" aria-label="VLANs">
    <header class="vlan-panel__header">
      <span class="vlan-panel__title">VLANs</span>
      <Button
        v-if="focusedVlan !== null"
        label="Show all"
        text
        size="small"
        @click="emit('update:focusedVlan', null)"
      />
      <Button
        icon="pi pi-times"
        text
        rounded
        size="small"
        severity="secondary"
        class="vlan-panel__close"
        aria-label="Hide VLANs"
        @click="emit('close')"
      />
    </header>

    <ul class="vlan-panel__list" aria-label="VLANs on this map">
      <li v-for="vlan in overlay.vlans" :key="vlan.id">
        <button
          type="button"
          class="vlan-row"
          :class="{
            'vlan-row--focused': vlan.id === focusedVlan,
            'vlan-row--faded': focusedVlan !== null && vlan.id !== focusedVlan,
          }"
          :aria-pressed="vlan.id === focusedVlan"
          @click="toggleFocus(vlan.id)"
        >
          <span class="vlan-row__swatch" :style="{ background: vlan.color }" />
          <span class="vlan-row__id">{{ vlan.id }}</span>
          <span class="vlan-row__name">{{ vlan.name }}</span>
          <span class="vlan-row__count" :title="`On ${vlan.links} links`">{{ vlan.links }}</span>
        </button>
      </li>
    </ul>

    <div v-if="overlay.oneEnded" class="vlan-panel__option vlan-panel__marks">
      <Checkbox
        :model-value="endMarks"
        :input-id="marksId"
        binary
        size="small"
        @update:model-value="emit('update:endMarks', $event)"
      />
      <label :for="marksId" title="VLANs that are configured at one end of a link only"
        >Mark one-end VLANs</label
      >
    </div>

    <div v-if="roles.length || targets.length" class="vlan-panel__ports">
      <div class="vlan-panel__ports-title">
        <span>Ordinary ports</span>
        <span v-if="roles.length" class="vlan-panel__state">{{
          portVlans.confirmed ? 'Confirmed' : 'Detected'
        }}</span>
      </div>
      <div class="vlan-panel__roles">
        <span v-for="role in roles" :key="`${role.label}-${role.id}`" class="vlan-panel__role">
          <span class="vlan-row__swatch" :style="{ background: overlay.colors.get(role.id) }" />
          {{ role.label }} {{ role.id }}
        </span>
        <span v-if="!roles.length">No data or voice VLAN</span>
      </div>
      <div v-if="roles.length" class="vlan-panel__option">
        <Checkbox
          :model-value="quietPorts"
          :input-id="quietId"
          binary
          size="small"
          @update:model-value="emit('update:quietPorts', $event)"
        />
        <label :for="quietId">Draw them thin</label>
      </div>
      <Button
        v-if="targets.length"
        :label="portVlans.confirmed ? 'Change…' : 'Confirm or change…'"
        size="small"
        text
        class="vlan-panel__configure"
        @click="dialogVisible = true"
      />
    </div>

    <dl v-if="linkDetails" class="vlan-panel__link">
      <template v-for="(end, i) in linkDetails" :key="i">
        <dt>{{ [end.name, end.port].filter(Boolean).join(' · ') }}</dt>
        <dd>{{ end.vlans || 'No VLAN data' }}</dd>
      </template>
    </dl>
    <p v-else class="vlan-panel__hint">
      Click a VLAN to see where it goes, or point at a link for its VLANs.
    </p>

    <NetworkMapPortVlansDialog
      v-model:visible="dialogVisible"
      :overlay="overlay"
      :targets="targets"
      :current-target-id="currentTargetId"
      :can-reset="canReset"
      :saving="saving"
      @save="store(() => save($event))"
      @reset="store(reset)"
    />
  </section>
</template>

<style scoped>
.vlan-panel {
  display: flex;
  flex-direction: column;
  width: 13.5rem;
  max-height: min(32rem, 70vh);
  border: 1px solid var(--p-surface-border);
  border-radius: 8px;
  background: var(--p-surface-card);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
  font-size: 0.8125rem;
}

.vlan-panel__header {
  display: flex;
  align-items: center;
  min-height: 2.25rem;
  padding: 0.125rem 0.25rem 0.125rem 0.75rem;
  border-bottom: 1px solid var(--p-surface-border);
}

.vlan-panel__title {
  flex: 1;
  font-weight: 600;
}

.vlan-panel__close {
  flex-shrink: 0;
}

.vlan-panel__list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  margin: 0;
  padding: 0.25rem;
  list-style: none;
}

.vlan-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.125rem 0.5rem;
  border: none;
  border-radius: 4px;
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}

.vlan-row:hover {
  background: var(--p-content-hover-background);
}

.vlan-row:focus-visible {
  outline: 2px solid var(--p-primary-color);
  outline-offset: -2px;
}

.vlan-row--focused {
  background: var(--p-highlight-background);
  color: var(--p-highlight-color);
}

.vlan-row--faded .vlan-row__swatch {
  opacity: 0.3;
}

.vlan-row__swatch {
  flex-shrink: 0;
  width: 1.25rem;
  height: 0.5rem;
}

.vlan-row__id {
  min-width: 2rem;
  font-variant-numeric: tabular-nums;
}

.vlan-row__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--p-text-muted-color);
}

.vlan-row__count {
  color: var(--p-text-muted-color);
  font-variant-numeric: tabular-nums;
}

.vlan-panel__ports {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  padding: 0.5rem 0.75rem;
  border-top: 1px solid var(--p-surface-border);
}

.vlan-panel__ports-title {
  display: flex;
  justify-content: space-between;
  font-weight: 600;
}

.vlan-panel__state {
  font-weight: 400;
  color: var(--p-text-muted-color);
}

.vlan-panel__roles {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.75rem;
}

.vlan-panel__role {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
}

.vlan-panel__configure {
  align-self: flex-start;
  margin-inline-start: -0.5rem;
}

.vlan-panel__option {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.vlan-panel__marks {
  padding: 0.5rem 0.75rem;
  border-top: 1px solid var(--p-surface-border);
}

.vlan-panel__hint,
.vlan-panel__link {
  margin: 0;
  padding: 0.5rem 0.75rem;
  border-top: 1px solid var(--p-surface-border);
  font-size: 0.75rem;
  line-height: 1.4;
}

.vlan-panel__hint,
.vlan-panel__link dt {
  color: var(--p-text-muted-color);
}

.vlan-panel__link dt {
  overflow-wrap: anywhere;
}

.vlan-panel__link dd {
  margin: 0 0 0.25rem;
  font-variant-numeric: tabular-nums;
}
</style>
