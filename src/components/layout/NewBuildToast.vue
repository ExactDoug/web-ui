<script setup>
import Button from 'primevue/button'
import { useNewBuildCheck } from '@/composables/useNewBuildCheck'
import { reloadPage } from '@/utils/navigation'

const { available, dismiss } = useNewBuildCheck()
</script>

<template>
  <Transition name="new-build-slide">
    <div v-if="available" class="new-build-toast" role="status" aria-live="polite">
      <div class="new-build-text">
        <span class="new-build-title">A new version is available</span>
        <span class="new-build-sub">Reload to use it. Unsaved changes will be lost.</span>
      </div>
      <div class="new-build-actions">
        <Button label="Later" size="small" severity="secondary" text @click="dismiss" />
        <Button label="Reload" size="small" icon="pi pi-refresh" @click="reloadPage" />
      </div>
    </div>
  </Transition>
</template>

<style scoped>
/* Under the reconnecting toast, which uses the same corner. */
.new-build-toast {
  position: fixed;
  bottom: 1.5rem;
  right: 1.5rem;
  width: 320px;
  max-width: calc(100vw - 3rem);
  z-index: 940;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  background: var(--p-surface-overlay);
  border: 1px solid var(--p-surface-border);
  border-radius: var(--p-border-radius-md, 0.5rem);
  box-shadow: 0 4px 16px color-mix(in srgb, #000 15%, transparent);
}

.new-build-text {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
}

.new-build-title {
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--p-text-color);
}

.new-build-sub {
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
}

.new-build-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}

@media (pointer: coarse) {
  .new-build-actions :deep(.p-button) {
    min-height: 44px;
  }
}

.new-build-slide-enter-active,
.new-build-slide-leave-active {
  transition:
    transform 0.25s ease,
    opacity 0.25s ease;
}

.new-build-slide-enter-from,
.new-build-slide-leave-to {
  transform: translateY(1rem);
  opacity: 0;
}
</style>
