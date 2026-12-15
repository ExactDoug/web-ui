import { computed, inject, provide, toValue } from 'vue'

const WHEEL_ZOOM_GATE_KEY = Symbol('wheel-zoom-gate')

const OFF = computed(() => false)

// Wheel events closer together than this are one scroll.
const GESTURE_GAP_MS = 500

let lastWheelAt = -Infinity
let startsGesture = true
let tracking = false

function stampWheel() {
  const now = performance.now()
  startsGesture = now - lastWheelAt > GESTURE_GAP_MS
  lastWheelAt = now
}

/** One passive window listener for all gates; window capture runs before any element's. */
export function trackWheelGestures() {
  if (tracking) return
  tracking = true
  window.addEventListener('wheel', stampWheel, { capture: true, passive: true })
}

/**
 * Whether the wheel event being dispatched began a scroll, rather than continuing one that
 * started elsewhere on the page.
 */
export function wheelStartsGesture() {
  return startsGesture
}

/**
 * Marks a scrolling page: wheel-zoomable content below it (WheelZoomGate) zooms only with
 * Ctrl/Cmd held, and the plain wheel scrolls the page. A nested provider cannot turn it off.
 *
 * @param {import('vue').MaybeRefOrGetter<boolean>} pageScrolls
 * @returns {import('vue').ComputedRef<boolean>}
 */
export function provideWheelZoomGate(pageScrolls) {
  const parent = inject(WHEEL_ZOOM_GATE_KEY, OFF)
  const needsModifier = computed(() => parent.value || toValue(pageScrolls) === true)
  provide(WHEEL_ZOOM_GATE_KEY, needsModifier)
  return needsModifier
}

/** @returns {import('vue').ComputedRef<boolean>} */
export function useWheelZoomGate() {
  return inject(WHEEL_ZOOM_GATE_KEY, OFF)
}
