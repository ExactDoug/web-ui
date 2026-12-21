<script setup>
import FigureTile from '@/components/data-center/FigureTile.vue'

defineProps({
  /** @type {Array<{ id: string, label: string, icon: object, value: string }>} */
  figures: { type: Array, required: true },
})
</script>

<template>
  <section class="traffic-figures" aria-label="Current traffic">
    <FigureTile
      v-for="figure in figures"
      :key="figure.id"
      :label="figure.label"
      :icon="figure.icon"
      :value="figure.value"
      tone="traffic"
      flat
    />
  </section>
</template>

<style scoped>
.traffic-figures {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
  gap: 0.5rem;
}
</style>
