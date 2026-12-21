<script setup>
/**
 * Opens the current map or dashboard full screen. A real link, so it can be opened in another
 * window or copied for a wall display. Draws nothing where there is nothing to show full screen,
 * or once it is.
 */
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import Button from 'primevue/button'
import { Maximize2 } from 'lucide-vue-next'
import { useLayout } from '@/composables/useLayout'
import { useNavTarget } from '@/composables/useNavTarget'
import { canBeFullScreen, fullScreenTarget, requestBrowserFullScreen } from '@/utils/fullScreen'

const route = useRoute()
const { isFullScreen } = useLayout()
const { linkBindings } = useNavTarget()

const link = computed(() =>
  canBeFullScreen(route) && !isFullScreen.value
    ? linkBindings(fullScreenTarget(route, true), requestBrowserFullScreen)
    : null,
)
</script>

<template>
  <Button
    v-if="link"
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
