<script setup>
/**
 * A widget's controls floating over its top-right corner, as the status map's: a button while
 * collapsed, a card with the slot's controls when open. The host gives itself
 * `position: relative` and keeps this outside any scroll container.
 */
import { ref, watch } from 'vue'
import Button from 'primevue/button'
import { ChevronsRight, SlidersHorizontal } from 'lucide-vue-next'
import { prefs } from '@/utils/appStorage'

const props = defineProps({
  /** e.g. `widget:<element guid>` */
  storageKey: { type: String, required: true },
  /** Names the toolbar for assistive technology, e.g. "Alarm controls". */
  label: { type: String, required: true },
  /** Something set in the card is in effect (a filter): the collapsed button carries a dot. */
  badge: { type: Boolean, default: false },
  /** The collapsed button's tooltip while `badge` is set. */
  badgeHint: { type: String, default: '' },
  /** Opens the card while true, e.g. while rows are selected and their actions live in it. */
  forceOpen: { type: Boolean, default: false },
})

// Lucide pads each glyph inside its 24-unit box, so the icon is sized up to fill the button.
const ICON_SIZE = 20

// One prefs field for every host, keyed by host.
const PREFS_FIELD = 'floatingControls.collapsed'

function readCollapsedMap() {
  const stored = prefs.get(PREFS_FIELD, {})
  return stored && typeof stored === 'object' ? stored : {}
}

const collapsed = ref(readCollapsedMap()[props.storageKey] ?? true)

function setCollapsed(value) {
  collapsed.value = value
  prefs.set(PREFS_FIELD, { ...readCollapsedMap(), [props.storageKey]: value })
}

// Not remembered: the card opens for the selection, not as the user's choice.
watch(
  () => props.forceOpen,
  (open) => {
    if (open) collapsed.value = false
  },
  { immediate: true },
)
</script>

<template>
  <div class="floating-controls" :class="{ 'floating-controls--collapsed': collapsed }">
    <span v-if="collapsed" class="fc-button">
      <Button
        severity="secondary"
        text
        rounded
        aria-label="Show controls"
        :aria-expanded="false"
        v-tooltip.left="badge && badgeHint ? badgeHint : 'Show controls'"
        @click="setCollapsed(false)"
      >
        <template #icon>
          <SlidersHorizontal :size="ICON_SIZE" />
        </template>
      </Button>
      <span v-if="badge" class="fc-badge" aria-hidden="true" />
    </span>

    <div v-else class="fc-card" role="toolbar" :aria-label="label">
      <slot />
      <div class="fc-divider" />
      <Button
        severity="secondary"
        text
        rounded
        aria-label="Hide controls"
        :aria-expanded="true"
        v-tooltip.bottom="'Hide controls'"
        @click="setCollapsed(true)"
      >
        <template #icon>
          <ChevronsRight :size="ICON_SIZE" />
        </template>
      </Button>
    </div>
  </div>
</template>

<style scoped>
.floating-controls {
  position: absolute;
  top: 0.25rem;
  right: 0.75rem;
  z-index: 2;
  max-width: calc(100% - 1.5rem);
}

.fc-card,
.floating-controls--collapsed {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.25rem 0.3rem;
  border: 1px solid var(--p-surface-border);
  border-radius: 8px;
  background: var(--p-surface-card);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
}

.fc-card {
  flex-wrap: wrap;
}

.floating-controls--collapsed {
  padding: 0.15rem;
  opacity: 0.6;
  transition: opacity 0.15s;
}

:hover > .floating-controls--collapsed,
.floating-controls--collapsed:focus-within,
.floating-controls--collapsed:has(.fc-badge) {
  opacity: 1;
}

.fc-button {
  position: relative;
  display: inline-flex;
}

.fc-badge {
  position: absolute;
  top: 0.3rem;
  right: 0.3rem;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--p-primary-color);
  box-shadow: 0 0 0 2px var(--p-surface-card);
  pointer-events: none;
}

.fc-divider {
  width: 1px;
  height: 1.25rem;
  background: var(--p-surface-border);
  margin: 0 0.125rem;
  flex-shrink: 0;
}
</style>
