/** iPadOS reports itself as a Mac, but no Mac has a touch screen. */
export function isIos() {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}

/**
 * Stops iOS zooming into a tapped field. Only there: iOS still allows a pinch past this limit,
 * Android does not. The last viewport tag wins, and the served one has to stay as it is: a head
 * that differs from the served page means another build.
 */
export function capFocusZoom() {
  if (!isIos()) return
  const viewport = document.createElement('meta')
  viewport.name = 'viewport'
  viewport.content = 'width=device-width, initial-scale=1.0, maximum-scale=1.0'
  document.head.append(viewport)
}
