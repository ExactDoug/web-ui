<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import {
  useWheelZoomGate,
  trackWheelGestures,
  wheelStartsGesture,
} from '@/composables/useWheelZoomGate'

const HINT_MS = 1500

const IS_MAC = /Mac|iPhone|iPad/.test(navigator.userAgentData?.platform ?? navigator.platform ?? '')
const hintText = `${IS_MAC ? 'Cmd' : 'Ctrl'} + scroll to zoom`

const needsModifier = useWheelZoomGate()
const rootRef = ref(null)
const hintVisible = ref(false)
let hintTimer = null

function showHint() {
  hintVisible.value = true
  clearTimeout(hintTimer)
  hintTimer = setTimeout(() => (hintVisible.value = false), HINT_MS)
}

// Capture phase on the wrapper: the chart or map library inside never sees a plain wheel, and
// with nothing preventing it the browser scrolls the page. A trackpad pinch arrives as
// Ctrl + wheel, so it still zooms.
function onWheel(event) {
  if (!needsModifier.value) return
  if (event.ctrlKey || event.metaKey) {
    // Over the margins a library leaves alone, Ctrl + wheel would zoom the browser page.
    event.preventDefault()
    return
  }
  event.stopPropagation()
  if (wheelStartsGesture()) showHint()
}

onMounted(() => {
  trackWheelGestures()
  rootRef.value.addEventListener('wheel', onWheel, { capture: true, passive: false })
})

onBeforeUnmount(() => {
  rootRef.value?.removeEventListener('wheel', onWheel, { capture: true })
  clearTimeout(hintTimer)
})
</script>

<template>
  <div ref="rootRef" class="wheel-zoom-gate">
    <slot />
    <Transition name="wheel-zoom-hint">
      <div v-if="hintVisible" class="wheel-zoom-gate__hint" aria-hidden="true">
        {{ hintText }}
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.wheel-zoom-gate {
  position: relative;
  width: 100%;
  height: 100%;
  isolation: isolate;
}

.wheel-zoom-gate__hint {
  position: absolute;
  top: 50%;
  left: 50%;
  /* Above Leaflet's panes and controls (up to 1000). */
  z-index: 1100;
  transform: translate(-50%, -50%);
  padding: 0.375rem 0.75rem;
  border-radius: 999px;
  background: var(--p-tooltip-background, var(--p-surface-700));
  color: var(--p-tooltip-color, var(--p-surface-0));
  font-size: 0.8125rem;
  white-space: nowrap;
  pointer-events: none;
}

.wheel-zoom-hint-enter-active,
.wheel-zoom-hint-leave-active {
  transition: opacity 0.2s;
}

.wheel-zoom-hint-enter-from,
.wheel-zoom-hint-leave-to {
  opacity: 0;
}
</style>
