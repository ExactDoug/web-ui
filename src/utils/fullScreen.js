// Full-screen view of one map or dashboard. It lives in the address, so a link opens a wall
// display the same way the toolbar button does.

const FULL_SCREEN_QUERY = 'fullscreen'

/**
 * Routes opt in with `meta.fullScreen`; without an open item there is nothing to fill the screen.
 *
 * @param {import('vue-router').RouteLocationNormalized} route
 * @returns {boolean}
 */
export function canBeFullScreen(route) {
  return !!route.meta.fullScreen && Object.values(route.params).some(Boolean)
}

/**
 * @param {import('vue-router').RouteLocationNormalized} route
 * @returns {boolean}
 */
export function isFullScreenRoute(route) {
  return canBeFullScreen(route) && route.query[FULL_SCREEN_QUERY] === '1'
}

/**
 * The same view with or without the console around it.
 *
 * @param {import('vue-router').RouteLocationNormalized} route
 * @param {boolean} fullScreen
 * @returns {import('vue-router').RouteLocationRaw}
 */
export function fullScreenTarget(route, fullScreen) {
  const { [FULL_SCREEN_QUERY]: _dropped, ...query } = route.query
  if (fullScreen) query[FULL_SCREEN_QUERY] = '1'
  return { name: route.name, params: route.params, query }
}

/**
 * Navigation guard: a drill-down from a full-screen view to another map or dashboard stays full
 * screen. Leaving it keeps the path.
 *
 * @param {import('vue-router').RouteLocationNormalized} to
 * @param {import('vue-router').RouteLocationNormalized} from
 * @returns {import('vue-router').RouteLocationRaw|undefined} undefined to go on as asked
 */
export function keepFullScreen(to, from) {
  if (to.path === from.path || !isFullScreenRoute(from)) return undefined
  if (!canBeFullScreen(to) || isFullScreenRoute(to)) return undefined
  return fullScreenTarget(to, true)
}

/**
 * Covers the page with the browser's own full screen. The whole document, not the view's element:
 * menus, dialogs and toasts are drawn in `body`. Call synchronously from a user gesture. iPhones
 * have no such API for pages; there the view fills the window instead.
 */
export function requestBrowserFullScreen() {
  document.documentElement.requestFullscreen?.()?.catch(() => {})
}
