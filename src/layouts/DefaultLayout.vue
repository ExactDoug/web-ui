<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { PanelLeftOpen } from 'lucide-vue-next'
import AppHeader from '@/components/layout/AppHeader.vue'
import AppNavigation from '@/components/layout/AppNavigation.vue'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import ErrorBoundary from '@/components/common/ErrorBoundary.vue'
import FullScreenExit from '@/components/layout/FullScreenExit.vue'
import RegionFocusHint from '@/components/layout/RegionFocusHint.vue'
import ObjectIconPreviewBar from '@/components/objects/ObjectIconPreviewBar.vue'
import GlobalSearch from '@/components/search/GlobalSearch.vue'
import {
  MAIN_MIN_WIDTH_REM,
  RAIL_WIDTH,
  RAIL_WIDTH_COLLAPSED,
  useLayout,
} from '@/composables/useLayout'
import { useFullScreen } from '@/composables/useFullScreen'
import { useAlarmFeed } from '@/composables/useAlarmFeed'
import { useObjectStatusSync } from '@/composables/useObjectStatusSync'
import { useObjectChangeStream } from '@/composables/useObjectChangeStream'
import { focusRegion, useRegionFocus } from '@/composables/useRegionFocus'
import { useFilterShortcut } from '@/composables/useFilterShortcut'
import { provideToolbarFold } from '@/composables/useToolbarFold'
import { useModuleRuntime } from '@/modules'

useAlarmFeed()
const objectChanges = useObjectChangeStream()
// Status changes arrive with the stream; alarm-driven rereads only stand in while it is not open.
useObjectStatusSync({ enabled: () => !objectChanges.isOpen.value })
useModuleRuntime()

// F6 pane cycling between the layout's landmark regions. `activeRegion` is the pane F6 last
// moved to.
const { activeRegion } = useRegionFocus()

// Resolves by walking out from the focused element, so views register nothing.
useFilterShortcut()

const route = useRoute()
const { isFullScreen, leave: leaveFullScreen } = useFullScreen()
const {
  isNavCollapsed,
  isSidebarVisible,
  isSidebarCollapsed,
  isSidebarOverlay,
  isSidebarDrawerOpen,
  setSidebarVisible,
  showSidebar,
  hideSidebar,
  hasOwnFullScreenExit,
} = useLayout()

watch(
  () => route.meta.sidebar,
  (value) => setSidebarVisible(!!value),
  { immediate: true },
)

const sidebarRef = ref(null)
const reopenRef = ref(null)
const mainRef = ref(null)
// A pane narrower than the view (a detail beside its list) provides its own.
provideToolbarFold(mainRef)

const isOverlay = computed(() => isSidebarVisible.value && isSidebarOverlay.value)
const isDrawerOpen = computed(() => isOverlay.value && isSidebarDrawerOpen.value)
const showSidebarPane = computed(() =>
  isSidebarOverlay.value ? isDrawerOpen.value : isSidebarVisible.value && !isSidebarCollapsed.value,
)
// In overlay mode the strip stays under the open drawer, so closing it does not move the view.
const showReopen = computed(
  () => isSidebarVisible.value && (isSidebarOverlay.value || isSidebarCollapsed.value),
)

// The docked sidebar's cap: it never takes the view below what keeps it docked.
const layoutStyle = computed(() => ({
  '--layout-rail-width': `${isNavCollapsed.value ? RAIL_WIDTH_COLLAPSED : RAIL_WIDTH}px`,
  '--layout-main-min-width': `${MAIN_MIN_WIDTH_REM}rem`,
}))

const layoutClass = computed(() => ({
  'default-layout': true,
  'sidebar-hidden': !isSidebarVisible.value,
  'sidebar-collapsed':
    isSidebarVisible.value && !isSidebarOverlay.value && isSidebarCollapsed.value,
  'sidebar-overlay': isOverlay.value,
  'sidebar-drawer-open': isDrawerOpen.value,
  'full-screen': isFullScreen.value,
}))

function openSidebar() {
  showSidebar()
  if (isDrawerOpen.value) nextTick(() => focusRegion(sidebarRef.value?.$el))
}

/** Focus inside the drawer would be left on a hidden element, so it moves to `returnTo`. */
function closeDrawer(returnTo) {
  const hadFocus = sidebarRef.value?.$el?.contains(document.activeElement)
  hideSidebar()
  if (hadFocus) focusRegion(returnTo)
}

// Picking something in the drawer navigates; a tree expand, a filter or a ctrl-click does not.
watch(
  () => route.path,
  () => {
    if (isDrawerOpen.value) closeDrawer(mainRef.value)
  },
)

function onSidebarKeydown(event) {
  // A filter's own Escape (clearing it) is default-prevented.
  if (event.key !== 'Escape' || event.defaultPrevented || !isDrawerOpen.value) return
  closeDrawer(reopenRef.value)
}

const isFullBleed = computed(() => !!route.meta.fullBleed)
</script>

<template>
  <div :class="layoutClass" :style="layoutStyle">
    <AppHeader class="layout-header" />
    <AppNavigation class="layout-nav" />
    <AppSidebar
      v-show="showSidebarPane"
      ref="sidebarRef"
      class="layout-sidebar"
      @keydown="onSidebarKeydown"
    />
    <button
      v-if="showReopen"
      ref="reopenRef"
      class="layout-sidebar-reopen"
      :class="{ 'layout-sidebar-reopen--overlay': isSidebarOverlay }"
      type="button"
      aria-label="Show sidebar"
      :aria-expanded="isSidebarOverlay ? isDrawerOpen : undefined"
      v-tooltip.right="'Show sidebar'"
      @click="openSidebar"
    >
      <PanelLeftOpen v-if="isSidebarOverlay" :size="18" aria-hidden="true" />
      <i v-else class="pi pi-chevron-right" />
    </button>
    <!-- Pointer only: Escape closes the drawer for the keyboard. -->
    <!-- eslint-disable-next-line vuejs-accessibility/click-events-have-key-events, vuejs-accessibility/no-static-element-interactions -->
    <div v-if="isDrawerOpen" class="layout-sidebar-backdrop" @click="closeDrawer(mainRef)" />
    <!-- tabindex="-1" so a navigation can put the keyboard here; it is never a tab stop. -->
    <main
      ref="mainRef"
      class="layout-main"
      :class="{ 'layout-main--full-bleed': isFullBleed }"
      tabindex="-1"
      aria-label="Content"
    >
      <div class="layout-main-inner">
        <!-- Only the routed view, so a crashing view leaves navigation usable. -->
        <ErrorBoundary :reset-key="route.path">
          <router-view />
        </ErrorBoundary>
      </div>
    </main>
    <FullScreenExit v-if="isFullScreen && !hasOwnFullScreenExit" @leave="leaveFullScreen" />
    <RegionFocusHint :region="activeRegion" />
    <ObjectIconPreviewBar class="layout-footer" />
    <!-- Inside the layout for the custom-icon registry it provides. -->
    <GlobalSearch />
  </div>
</template>

<style>
.default-layout {
  display: grid;
  grid-template-areas:
    'header header header'
    'nav sidebar main'
    'footer footer footer';
  grid-template-rows: auto 1fr auto;
  grid-template-columns: auto auto 1fr;
  height: 100%;
}

/*
 * Panes take focus only from script (F6, navigation), so a ring on them marks nothing. The F6
 * target is excluded here rather than overridden: `:focus` outweighs an attribute selector.
 */
.default-layout > main:not([data-region-focus]):focus,
.default-layout > aside:not([data-region-focus]):focus,
.default-layout > nav:not([data-region-focus]):focus,
.default-layout > [role='banner']:not([data-region-focus]):focus {
  outline: none;
}

/* Inset outline: takes no space and is not clipped at the window edge. */
.default-layout > [data-region-focus] {
  outline: 1px solid var(--p-primary-color);
  outline-offset: -1px;
}

/* Windows high contrast throws user colours away; `Highlight` is the system's own. */
@media (forced-colors: active) {
  .default-layout > [data-region-focus] {
    outline-color: Highlight;
  }
}

.layout-header {
  grid-area: header;
}

.layout-nav {
  grid-area: nav;
}

.layout-sidebar {
  grid-area: sidebar;
}

/* A wider stored width comes back once the window has room for it. */
.default-layout:not(.sidebar-overlay) > .layout-sidebar {
  max-width: calc(100vw - var(--layout-rail-width) - var(--layout-main-min-width));
}

.layout-main {
  grid-area: main;
  overflow: auto;
  padding: 1rem;
  padding-bottom: 0rem;
}

.layout-main--full-bleed {
  padding: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.layout-main-inner {
  height: 100%;
}

.layout-main--full-bleed .layout-main-inner {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.layout-footer {
  grid-area: footer;
}

.sidebar-hidden {
  grid-template-columns: auto 0 1fr;
}

.sidebar-collapsed {
  grid-template-columns: auto 1rem 1fr;
}

.layout-sidebar-reopen {
  grid-area: sidebar;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 0.75rem;
  border: none;
  border-right: 1px solid var(--p-surface-border);
  background: var(--p-surface-card);
  color: var(--p-text-muted-color);
  font-size: 0.7rem;
  cursor: pointer;
}

.layout-sidebar-reopen:hover {
  color: var(--p-primary-color);
  background: var(--p-surface-ground);
}

/* Narrower than sidebarOverlayQuery: the sidebar opens as a drawer over the content. */
.sidebar-overlay {
  /* Containing block for the drawer, which keeps its grid area as the anchor. */
  position: relative;
  grid-template-columns: auto 2.25rem 1fr;
}

/* Leaflet panes and other z-indexes inside a view stay under the drawer. */
.sidebar-overlay > .layout-main {
  isolation: isolate;
}

.layout-sidebar-reopen--overlay {
  font-size: inherit;
}

.sidebar-drawer-open > .layout-sidebar {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  /* Under PrimeVue overlays (1000 and up), so menus opened from the drawer show above it. */
  z-index: 20;
  max-width: 85vw;
  box-shadow: 4px 0 16px color-mix(in srgb, #000 22%, transparent);
}

.layout-sidebar-backdrop {
  grid-row: sidebar;
  grid-column: sidebar-start / main-end;
  position: absolute;
  inset: 0;
  z-index: 19;
  background: var(--p-mask-background, rgba(0, 0, 0, 0.4));
}

.default-layout.full-screen {
  grid-template-areas:
    'main'
    'footer';
  grid-template-rows: 1fr auto;
  grid-template-columns: 1fr;
}

/* Hidden, not unmounted: the views teleport their trees into the sidebar. */
.default-layout.full-screen
  > :is(
    .layout-header,
    .layout-nav,
    .layout-sidebar,
    .layout-sidebar-reopen,
    .layout-sidebar-backdrop
  ) {
  display: none;
}
</style>
