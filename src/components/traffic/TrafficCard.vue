<script setup>
/** A titled block of the traffic views, drawn as a titled dashboard element. */
defineProps({
  title: { type: String, required: true },
  /** PrimeIcons class */
  icon: { type: String, default: null },
})
</script>

<template>
  <section class="traffic-card">
    <header class="traffic-card__header">
      <i v-if="icon" :class="icon" class="traffic-card__icon" aria-hidden="true" />
      <h3 class="traffic-card__title">{{ title }}</h3>
    </header>
    <div class="traffic-card__body">
      <slot />
    </div>
  </section>
</template>

<style scoped>
/* Same frame and header as DashboardWidget. */
.traffic-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  background: var(--p-surface-card);
  border: 1px solid var(--p-surface-border);
  border-radius: 8px;
  overflow: hidden;
}

.traffic-card__header {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-shrink: 0;
  min-height: 2rem;
  padding: 0.35rem 0.6rem;
  border-bottom: 1px solid var(--p-surface-border);
  background: var(--p-surface-ground);
  color: var(--p-text-color);
}

.traffic-card__icon {
  font-size: 0.75rem;
}

.traffic-card__title {
  flex: 1;
  margin: 0;
  font-size: 0.8125rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.traffic-card__body {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  padding: 0.375rem 0.5rem;
}
</style>
