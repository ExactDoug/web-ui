import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { capFocusZoom } from '../focusZoom'

const SERVED = '<meta name="viewport" content="width=device-width, initial-scale=1.0">'
const viewports = () => [...document.head.querySelectorAll('meta[name="viewport"]')]

function onDevice(userAgent, platform, maxTouchPoints) {
  vi.stubGlobal('navigator', { userAgent, platform, maxTouchPoints })
}

describe('capFocusZoom', () => {
  beforeEach(() => {
    document.head.innerHTML = SERVED
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    document.head.innerHTML = ''
  })

  it.each([
    ['an iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)', 'iPhone', 5],
    ['an iPad', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5],
  ])('caps the zoom on %s and leaves the served tag alone', (_what, ...device) => {
    onDevice(...device)
    capFocusZoom()
    expect(viewports()).toHaveLength(2)
    expect(viewports()[0].outerHTML).toBe(SERVED)
    expect(viewports()[1].content).toContain('maximum-scale=1.0')
  })

  it.each([
    ['an Android phone', 'Mozilla/5.0 (Linux; Android 16; Pixel 9)', 'Linux armv81', 5],
    ['a Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0],
  ])('leaves %s alone', (_what, ...device) => {
    onDevice(...device)
    capFocusZoom()
    expect(viewports()).toHaveLength(1)
  })
})
