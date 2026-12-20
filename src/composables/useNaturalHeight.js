import { inject, onBeforeUnmount, provide, toValue, watch } from 'vue'

const NATURAL_HEIGHT_KEY = Symbol('widget-natural-height')

/**
 * DashboardWidget: collects the card height a widget's content wants, for the canvas to size its
 * row by.
 *
 * @param {import('vue').Ref<HTMLElement|null>} card - the widget's card element
 * @param {(px: number|null) => void} report - null when the widget has no height of its own
 */
export function provideNaturalHeight(card, report) {
  provide(NATURAL_HEIGHT_KEY, { card, report })
}

/**
 * Reports the card height that shows `content` whole, for a widget whose content scrolls inside
 * `scroller`. Legacy sizes an element that does not fill to its content (a status map to its
 * whole tile grid); outside a dashboard widget it does nothing.
 *
 * @param {import('vue').MaybeRefOrGetter<HTMLElement|null>} scroller
 * @param {import('vue').MaybeRefOrGetter<HTMLElement|null>} content - its natural-height child;
 *   null when the content only fills what it gets (a chart)
 */
export function useNaturalHeight(scroller, content) {
  const sink = inject(NATURAL_HEIGHT_KEY, null)
  if (!sink) return

  let last
  function send(px) {
    if (px === last) return
    last = px
    sink.report(px)
  }

  function measure() {
    const card = sink.card.value
    const box = toValue(scroller)
    const inner = toValue(content)
    if (!card || !box || !inner) return send(null)
    // The chrome around the scroller does not change with the height the row gives the card.
    send(card.offsetHeight - box.clientHeight + inner.offsetHeight)
  }

  const observer = new ResizeObserver(measure)
  watch(
    () => [toValue(scroller), toValue(content)],
    ([box, inner]) => {
      observer.disconnect()
      if (box) observer.observe(box)
      if (inner) observer.observe(inner)
      measure()
    },
    { immediate: true, flush: 'post' },
  )

  onBeforeUnmount(() => {
    observer.disconnect()
    send(null)
  })
}
