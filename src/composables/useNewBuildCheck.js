import { onMounted, onUnmounted, ref } from 'vue'
import { fetchConsolePage } from '@/api/consolePageApi'

/**
 * Compares the whole head, not only the entry script: a build can change just a meta tag. The
 * running head only ever gains elements (lazy chunks, injected styles), so a served one that is
 * missing from it comes from another build.
 *
 * @param {Document} page
 */
function isRunningBuild(page) {
  const running = [...document.head.children]
  return [...page.head.querySelectorAll('script, link, meta')].every((served) =>
    running.some((element) => element.isEqualNode(served)),
  )
}

/**
 * Whether the web server has another build than the one running. A Home Screen app or a tab can be
 * resumed, or restored from the browser's cache, long after its code was loaded.
 */
export function useNewBuildCheck() {
  const available = ref(false)
  let servedHead = null
  let dismissedHead = null
  let checking = false

  async function check() {
    if (checking || document.visibilityState === 'hidden') return
    checking = true
    try {
      const page = await fetchConsolePage()
      // A sign-in page of a proxy or a captive portal is not a build.
      if (!page.getElementById('app')) return
      servedHead = page.head.innerHTML
      available.value = !isRunningBuild(page) && servedHead !== dismissedHead
    } catch {
      // Offline or mid-deploy; the next return to the page checks again.
    } finally {
      checking = false
    }
  }

  /** Not offered again until yet another build is served. */
  function dismiss() {
    dismissedHead = servedHead
    available.value = false
  }

  onMounted(() => {
    // The dev server rewrites index.html as files change.
    if (!import.meta.env.PROD) return
    document.addEventListener('visibilitychange', check)
    check()
  })
  onUnmounted(() => document.removeEventListener('visibilitychange', check))

  return { available, dismiss }
}
