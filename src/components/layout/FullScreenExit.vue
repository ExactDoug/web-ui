<script setup>
/**
 * The way out of a full-screen view without a keyboard. It fades while the pointer rests, so a
 * wall display shows only its map or dashboard.
 */
import { onMounted, onUnmounted, ref } from 'vue'
import Button from 'primevue/button'
import { Minimize2 } from 'lucide-vue-next'

const emit = defineEmits(['leave'])

const IDLE_MS = 3000

const idle = ref(false)
let timer = null

function wake() {
  idle.value = false
  clearTimeout(timer)
  timer = setTimeout(() => (idle.value = true), IDLE_MS)
}

onMounted(() => {
  wake()
  // Capture: a canvas may stop the event.
  window.addEventListener('pointermove', wake, true)
  window.addEventListener('pointerdown', wake, true)
})
onUnmounted(() => {
  clearTimeout(timer)
  window.removeEventListener('pointermove', wake, true)
  window.removeEventListener('pointerdown', wake, true)
})
</script>

<template>
  <Button
    class="full-screen-exit"
    :class="{ 'full-screen-exit--idle': idle }"
    label="Exit full screen"
    size="small"
    severity="secondary"
    @click="emit('leave')"
  >
    <template #icon><Minimize2 :size="14" aria-hidden="true" /></template>
  </Button>
</template>

<style scoped>
/* Bottom left: maps keep their tools in the other corners. Under PrimeVue overlays. */
.full-screen-exit {
  position: fixed;
  bottom: 1rem;
  left: 1rem;
  z-index: 900;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
  transition: opacity 0.25s ease;
}

/* The first tap on a phone only brings it back. */
.full-screen-exit--idle:not(:focus-visible) {
  opacity: 0;
  pointer-events: none;
}

@media (pointer: coarse) {
  .full-screen-exit {
    min-height: 44px;
  }
}
</style>
