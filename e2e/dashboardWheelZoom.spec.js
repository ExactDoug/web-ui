// On a scrolling board, the plain wheel over a chart or map scrolls the board; Ctrl + wheel zooms
// the widget. Demo board "Widget Showcase" (scrollable).
import { test, expect } from './fixtures.js'
import { useMocks } from './support.js'

test.skip(!useMocks, 'works on the demo dashboards of the fixtures')

const WIDGET_SHOWCASE = 703

/** What changes when the widget zooms: none of these has a DOM state for its zoom level. */
const WIDGETS = [
  {
    name: 'line chart',
    selector: '.line-chart-widget',
    zoomState: async (gate) =>
      (await gate.locator('canvas').first().screenshot()).toString('base64'),
  },
  {
    name: 'network map',
    selector: '.network-map-widget',
    zoomState: (gate) => gate.locator('.network-map-overlay > g').first().getAttribute('transform'),
  },
  {
    name: 'geo map',
    selector: '.geo-map-widget',
    zoomState: (gate) =>
      gate.locator('.leaflet-map-pane').evaluate((el) => {
        const tiles = [...el.querySelectorAll('.leaflet-tile-container')]
        return tiles.map((t) => t.style.transform).join(' ') + el.style.transform
      }),
  },
]

const scrollTop = (page) =>
  page
    .locator('.grid-area')
    .first()
    .evaluate((el) => el.scrollTop)

async function pointAt(page, gate) {
  const b = await gate.boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
}

for (const { name, selector, zoomState } of WIDGETS) {
  test(`the plain wheel over the ${name} scrolls the board, Ctrl + wheel zooms it`, async ({
    page,
  }) => {
    await page.goto(`/dashboards/${WIDGET_SHOWCASE}`)
    // The board embeds a dashboard with the same widgets further down: the first is the board's.
    const gate = page.locator(`${selector} .wheel-zoom-gate`).first()
    await gate.scrollIntoViewIfNeeded()
    await pointAt(page, gate)

    const before = await scrollTop(page)
    await page.mouse.wheel(0, 150)
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(before)
    await expect(gate.locator('.wheel-zoom-gate__hint')).toBeVisible()
    await expect(gate.locator('.wheel-zoom-gate__hint')).toHaveCount(0)

    await pointAt(page, gate)
    // Hover effects (the chart's axis pointer) settle first.
    await page.waitForTimeout(500)
    const unzoomed = await zoomState(gate)
    const scrolled = await scrollTop(page)
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -300)
    await page.keyboard.up('Control')
    await expect.poll(() => zoomState(gate)).not.toBe(unzoomed)
    expect(await scrollTop(page)).toBe(scrolled)
    await expect(gate.locator('.wheel-zoom-gate__hint')).toHaveCount(0)
  })
}
