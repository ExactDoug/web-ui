/** iPadOS reports itself as a Mac; its touch points give it away. */
function isIos() {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}

/**
 * Stops iOS zooming into a tapped field. iOS only: on Android it would turn off pinch zoom too.
 * The last viewport tag wins, so the served one can stay as it is.
 */
export function capFocusZoom() {
  if (!isIos()) return
  const viewport = document.createElement('meta')
  viewport.name = 'viewport'
  viewport.content = 'width=device-width, initial-scale=1.0, maximum-scale=1.0'
  document.head.append(viewport)
}
