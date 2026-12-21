import { onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { isTypingTarget } from '@/composables/useActionShortcuts'
import { useLayout } from '@/composables/useLayout'
import { fullScreenTarget, isFullScreenRoute } from '@/utils/fullScreen'

// Escape closes these first.
const OPEN_OVERLAYS =
  '.p-dialog-mask, .p-drawer-mask, .p-menu-overlay, .p-tieredmenu-overlay, .p-contextmenu, ' +
  '.p-popover, .p-select-overlay, .p-multiselect-overlay'

/**
 * Keeps the layout's full-screen state, the address and the browser's full screen together. For
 * the layout; anything else reads `useLayout().isFullScreen`.
 */
export function useFullScreen() {
  const route = useRoute()
  const router = useRouter()
  const { isFullScreen, setFullScreen, setFullScreenLeave } = useLayout()
  /** The browser's full screen covers the page itself, not a video inside a widget. */
  let coversPage = false

  watch(
    () => isFullScreenRoute(route),
    (fullScreen) => {
      setFullScreen(fullScreen)
      if (!fullScreen && coversPage) document.exitFullscreen()
    },
    { immediate: true },
  )

  function leaveRoute() {
    if (!isFullScreenRoute(route)) return
    const target = fullScreenTarget(route, false)
    // Entered from the toolbar: step back, so Back does not return to the full-screen view.
    if (window.history.state?.back === router.resolve(target).fullPath) router.back()
    else router.replace(target)
  }

  function leave() {
    // `fullscreenchange` then leaves the route.
    if (coversPage) document.exitFullscreen()
    else leaveRoute()
  }

  function onFullscreenChange() {
    const covered = coversPage
    coversPage = document.fullscreenElement === document.documentElement
    if (covered && !document.fullscreenElement) leaveRoute()
  }

  // While the browser's full screen is on, Escape is the browser's.
  function onKeydown(event) {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    if (!isFullScreen.value || document.fullscreenElement) return
    if (isTypingTarget(event.target) || document.querySelector(OPEN_OVERLAYS)) return
    leaveRoute()
  }

  onMounted(() => {
    document.addEventListener('fullscreenchange', onFullscreenChange)
    window.addEventListener('keydown', onKeydown)
    setFullScreenLeave(leave)
  })
  onUnmounted(() => {
    document.removeEventListener('fullscreenchange', onFullscreenChange)
    window.removeEventListener('keydown', onKeydown)
    setFullScreenLeave(null)
    if (coversPage) document.exitFullscreen()
    setFullScreen(false)
  })

  return { isFullScreen, leave }
}
