import { computed, ref } from 'vue'
import { prefs } from '@/utils/appStorage'
import { DEFAULT_WIDTH as SIDEBAR_DEFAULT_WIDTH } from '@/stores/sidebarStore'
import { MEDIUM_WIDTH_REM, rootFontPx } from '@/composables/useWidthSteps'

/** px: AppNavigation's widths. */
export const RAIL_WIDTH = 90
export const RAIL_WIDTH_COLLAPSED = 60
/** rem: the main area's padding plus the width below which views fold. */
export const MAIN_MIN_WIDTH_REM = 2 + MEDIUM_WIDTH_REM

/**
 * The sidebar docks only where a default-width one leaves the view its 48rem, so a view that
 * stacks next to the docked sidebar does not go side by side again when it turns into a drawer.
 */
export function sidebarOverlayQuery(railWidth) {
  const minDocked = railWidth + SIDEBAR_DEFAULT_WIDTH + MAIN_MIN_WIDTH_REM * rootFontPx()
  return `(max-width: ${minDocked - 0.02}px)`
}

const isNavCollapsed = ref(prefs.get('navCollapsed', false) === true)
const isSidebarVisible = ref(false)
// User preference, independent of whether the current route offers a sidebar at all.
const isSidebarCollapsed = ref(prefs.get('sidebarCollapsed', false) === true)
const isAiChatOpen = ref(false)
// The open map or dashboard without the console around it. Follows the address (useFullScreen).
const isFullScreen = ref(false)
// Set by useFullScreen, which owns the history step and the browser's full screen.
let leaveFullScreenHandler = null
// Exits a view draws itself; the layout's floating exit stands in while there are none.
const ownFullScreenExits = ref(0)
const hasOwnFullScreenExit = computed(() => ownFullScreenExits.value > 0)

// jsdom has no matchMedia.
const overlayMedia = {
  expanded: globalThis.matchMedia?.(sidebarOverlayQuery(RAIL_WIDTH)) ?? null,
  collapsed: globalThis.matchMedia?.(sidebarOverlayQuery(RAIL_WIDTH_COLLAPSED)) ?? null,
}
const overlayMatches = () =>
  overlayMedia[isNavCollapsed.value ? 'collapsed' : 'expanded']?.matches ?? false

const isSidebarOverlay = ref(overlayMatches())
// Never stored: the drawer starts closed on every load and whenever the sidebar docks or undocks.
const isSidebarDrawerOpen = ref(false)

function syncSidebarOverlay() {
  const overlay = overlayMatches()
  if (overlay === isSidebarOverlay.value) return
  isSidebarOverlay.value = overlay
  isSidebarDrawerOpen.value = false
}
overlayMedia.expanded?.addEventListener('change', syncSidebarOverlay)
overlayMedia.collapsed?.addEventListener('change', syncSidebarOverlay)

/** For sign-out: `isAiChatOpen` is module state and would outlive the session. */
export function closeAiChat() {
  isAiChatOpen.value = false
}

export function useLayout() {
  function toggleNav() {
    isNavCollapsed.value = !isNavCollapsed.value
    prefs.set('navCollapsed', isNavCollapsed.value)
    syncSidebarOverlay()
  }

  function toggleSidebar() {
    isSidebarVisible.value = !isSidebarVisible.value
  }

  /** Docked: un-collapse (remembered). Overlay: open the drawer. */
  function showSidebar() {
    if (isSidebarOverlay.value) {
      isSidebarDrawerOpen.value = true
      return
    }
    isSidebarCollapsed.value = false
    prefs.set('sidebarCollapsed', false)
  }

  /** Docked: collapse (remembered). Overlay: close the drawer. */
  function hideSidebar() {
    if (isSidebarOverlay.value) {
      isSidebarDrawerOpen.value = false
      return
    }
    isSidebarCollapsed.value = true
    prefs.set('sidebarCollapsed', true)
  }

  function setSidebarVisible(visible) {
    isSidebarVisible.value = visible
  }

  function setFullScreen(fullScreen) {
    isFullScreen.value = fullScreen
  }

  function setFullScreenLeave(handler) {
    leaveFullScreenHandler = handler
  }

  function leaveFullScreen() {
    leaveFullScreenHandler?.()
  }

  /** @returns {() => void} call when the view's exit is gone */
  function registerFullScreenExit() {
    ownFullScreenExits.value++
    let registered = true
    return () => {
      if (registered) ownFullScreenExits.value--
      registered = false
    }
  }

  function toggleAiChat() {
    isAiChatOpen.value = !isAiChatOpen.value
  }

  return {
    isNavCollapsed,
    isSidebarVisible,
    isSidebarCollapsed,
    isSidebarOverlay,
    isSidebarDrawerOpen,
    isAiChatOpen,
    isFullScreen,
    hasOwnFullScreenExit,
    toggleNav,
    toggleSidebar,
    showSidebar,
    hideSidebar,
    setSidebarVisible,
    setFullScreen,
    setFullScreenLeave,
    leaveFullScreen,
    registerFullScreenExit,
    toggleAiChat,
    closeAiChat,
  }
}
