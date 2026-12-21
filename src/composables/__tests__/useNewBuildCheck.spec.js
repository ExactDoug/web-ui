import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { useNewBuildCheck } from '@/composables/useNewBuildCheck'

const HEAD = [
  '<meta name="viewport" content="width=device-width">',
  '<script type="module" crossorigin src="/static/index-a.js"></script>',
  '<link rel="stylesheet" crossorigin href="/static/index-a.css">',
].join('')

let visibility = 'visible'
let wrapper = null

const pageHtml = (head, body = '<div id="app"></div>') =>
  `<!DOCTYPE html><html><head>${head}</head><body>${body}</body></html>`

function serve(html, init) {
  fetch.mockImplementation(async () => new Response(html, init))
}

async function start() {
  let api
  wrapper = mount({
    setup() {
      api = useNewBuildCheck()
      return () => null
    },
  })
  await flushPromises()
  return api
}

async function comeBack(state = 'visible') {
  visibility = state
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
}

beforeEach(() => {
  visibility = 'visible'
  vi.stubEnv('PROD', true)
  vi.stubGlobal('fetch', vi.fn())
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  document.head.innerHTML = HEAD
  serve(pageHtml(HEAD))
})

afterEach(() => {
  wrapper?.unmount()
  document.head.innerHTML = ''
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('useNewBuildCheck', () => {
  it('offers nothing for the running build, whatever the app added to its head', async () => {
    document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="/static/lazy.css">')
    const { available } = await start()
    await comeBack()
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(available.value).toBe(false)
  })

  it.each([
    ['script', HEAD.replace('index-a.js', 'index-b.js')],
    ['stylesheet', HEAD.replace('index-a.css', 'index-b.css')],
    ['meta tag', HEAD.replace('width=device-width', 'width=device-width, maximum-scale=1')],
  ])('offers a build that differs in a %s on coming back', async (_what, head) => {
    const { available } = await start()
    serve(pageHtml(head))
    await comeBack()
    expect(available.value).toBe(true)
  })

  it('offers it at start too, when the browser restored an old copy', async () => {
    serve(pageHtml(HEAD.replace('index-a.js', 'index-b.js')))
    const { available } = await start()
    expect(available.value).toBe(true)
  })

  it('offers a dismissed build once, and the next one again', async () => {
    serve(pageHtml(HEAD.replace('index-a.js', 'index-b.js')))
    const { available, dismiss } = await start()
    dismiss()
    await comeBack()
    expect(available.value).toBe(false)

    serve(pageHtml(HEAD.replace('index-a.js', 'index-c.js')))
    await comeBack()
    expect(available.value).toBe(true)
  })

  it('ignores a page that is not the console, an error and a lost connection', async () => {
    serve(pageHtml('<meta name="portal">', '<form></form>'))
    const { available } = await start()
    serve(pageHtml(HEAD.replace('index-a.js', 'index-b.js')), { status: 502 })
    await comeBack()
    fetch.mockRejectedValue(new TypeError('Load failed'))
    await comeBack()
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(available.value).toBe(false)
  })

  it('does not ask while hidden, while a check runs, or after unmount', async () => {
    await start()
    await comeBack('hidden')
    expect(fetch).toHaveBeenCalledTimes(1)

    fetch.mockImplementation(() => new Promise(() => {}))
    await comeBack()
    await comeBack()
    expect(fetch).toHaveBeenCalledTimes(2)

    wrapper.unmount()
    await comeBack()
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('stays off on the dev server', async () => {
    vi.stubEnv('PROD', false)
    await start()
    await comeBack()
    expect(fetch).not.toHaveBeenCalled()
  })
})
