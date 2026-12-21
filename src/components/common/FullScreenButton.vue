<script setup>
/**
 * Opens the current map or dashboard full screen, and leaves it again from the same place. Opening
 * is a real link, so it can be opened in another window or copied for a wall display. Draws nothing
 * where there is nothing to show full screen.
 */
import { computed, onUnmounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import Button from 'primevue/button'
import { Maximize2, Minimize2 } from 'lucide-vue-next'
import { useLayout } from '@/composables/useLayout'
import { useNavTarget } from '@/composables/useNavTarget'
import { canBeFullScreen, fullScreenTarget, requestBrowserFullScreen } from '@/utils/fullScreen'

const route = useRoute()
const { isFullScreen, leaveFullScreen, registerFullScreenExit } = useLayout()
const { linkBindings } = useNavTarget()

const link = computed(() =>
  canBeFullScreen(route) && !isFullScreen.value
    ? linkBindings(fullScreenTarget(route, true), requestBrowserFullScreen)
    : null,
)

// While this exit is drawn, the layout leaves out its floating one.
let unregisterExit = null
watch(
  isFullScreen,
  (fullScreen) => {
    if (fullScreen && !unregisterExit) unregisterExit = registerFullScreenExit()
    if (!fullScreen && unregisterExit) {
      unregisterExit()
      unregisterExit = null
    }
  },
  { immediate: true },
)
onUnmounted(() => unregisterExit?.())
</script>

<template>
  <!-- A button, not a link: leaving may step back in history or close the browser's full screen. -->
  <Button
    v-if="isFullScreen"
    size="small"
    severity="secondary"
    text
    v-tooltip.bottom="'Exit full screen'"
    aria-label="Exit full screen"
    @click="leaveFullScreen"
  >
    <Minimize2 :size="14" aria-hidden="true" />
  </Button>
  <Button
    v-else-if="link"
    as="a"
    v-bind="link"
    size="small"
    severity="secondary"
    text
    v-tooltip.bottom="'Full screen'"
    aria-label="Full screen"
  >
    <Maximize2 :size="14" aria-hidden="true" />
  </Button>
</template>
