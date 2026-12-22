import fs from 'node:fs/promises'
import { test, expect } from './fixtures.js'
import { useMocks } from './support.js'

test.skip(!useMocks, 'needs the layered fixture map')

test('SVG export includes all saved layers and links regardless of viewport', async ({ page }) => {
  await page.goto('/network-maps/604')
  const visibleCanvas = page.locator('.network-map-canvas-wrap')
  await expect(visibleCanvas.locator('text', { hasText: 'db-primary' })).toBeVisible()
  await page
    .locator('.network-map-toolbar')
    .getByRole('button', { name: /^Layers/ })
    .click()
  await page
    .getByRole('region', { name: 'Layers' })
    .getByRole('button', { name: 'Hide layer Servers' })
    .click()
  await expect(visibleCanvas.locator('text', { hasText: 'web-01' })).toHaveCount(0)

  const overlay = visibleCanvas.locator('.network-map-overlay > g')
  const viewportBefore = await overlay.getAttribute('transform')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export full map as SVG' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/\.svg$/)
  const source = await fs.readFile(await download.path(), 'utf8')
  const exported = await page.evaluate((markup) => {
    const doc = new DOMParser().parseFromString(markup, 'image/svg+xml')
    return {
      error: doc.querySelector('parsererror')?.textContent ?? null,
      text: doc.documentElement.textContent,
      links: doc.querySelectorAll('[data-map-link]').length,
      bounds: doc.documentElement.getAttribute('viewBox')?.split(' ').map(Number),
      canvasCount: doc.querySelectorAll('canvas').length,
      images: Array.from(doc.querySelectorAll('image'), (image) => image.getAttribute('href')),
    }
  }, source)
  expect(exported.error).toBeNull()
  for (const name of ['web-01', 'web-02', 'db-primary', 'fw-dmz-01', 'Maintenance window']) {
    expect(exported.text).toContain(name)
  }
  expect(exported.links).toBe(3)
  expect(exported.bounds).toHaveLength(4)
  expect(exported.bounds[0] + exported.bounds[2]).toBeGreaterThan(470)
  expect(exported.bounds[1] + exported.bounds[3]).toBeGreaterThan(470)
  expect(exported.canvasCount).toBe(0)
  expect(exported.images.every((url) => url.startsWith('data:image/'))).toBe(true)
  await expect(page.locator('.map-svg-export-host')).toHaveCount(0)
  await expect(overlay).toHaveAttribute('transform', viewportBefore)
  await expect(visibleCanvas.locator('text', { hasText: 'web-01' })).toHaveCount(0)
})
