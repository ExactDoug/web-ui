import { nextTick, toValue } from 'vue'

const DEFAULT_DURATION = 200

function reducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

/**
 * Animates the children of a container from where they were to where a change puts them
 * (FLIP: a CSS grid placement cannot be transitioned). Children opt in with `data-flip-key`;
 * `data-flip-duration` (ms) overrides the duration for one of them.
 *
 * @param {import('vue').MaybeRefOrGetter<HTMLElement | null>} container
 */
export function useFlipAnimation(container) {
  const running = new WeakMap()

  function children() {
    return Array.from(toValue(container)?.querySelectorAll(':scope > [data-flip-key]') ?? [])
  }

  /**
   * Runs `mutate`, then slides every keyed child from its old place to its new one. A child that
   * is still moving starts from where it is on screen, so quick changes in a row stay smooth.
   *
   * @param {() => void} mutate - changes the reactive state the container renders from
   * @param {{ skip?: string | null }} [options] - key of a child to leave alone (one being dragged)
   */
  async function flip(mutate, { skip = null } = {}) {
    const before = new Map(children().map((el) => [el.dataset.flipKey, el.getBoundingClientRect()]))
    mutate()
    if (!before.size || reducedMotion()) return
    await nextTick()
    for (const el of children()) {
      const key = el.dataset.flipKey
      const from = before.get(key)
      if (!from || key === skip || typeof el.animate !== 'function') continue
      running.get(el)?.cancel()
      const to = el.getBoundingClientRect()
      const dx = from.left - to.left
      const dy = from.top - to.top
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue
      const duration = Number(el.dataset.flipDuration) || DEFAULT_DURATION
      running.set(
        el,
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
          duration,
          easing: 'ease',
        }),
      )
    }
  }

  return { flip }
}
