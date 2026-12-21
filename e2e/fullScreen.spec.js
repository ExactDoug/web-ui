// One map or dashboard without the console around it, on the fixture map 604 and dashboard 700.
import { test, expect } from './fixtures.js'
import { settle, useMocks } from './support.js'

test.skip(!useMocks, 'needs the fixture map and dashboard')

const main = (page) => page.getByRole('main', { name: 'Content' })
const canvas = (page) => page.locator('.network-map-canvas-wrap')
const enter = (page) => page.getByRole('link', { name: 'Full screen' })
const exit = (page) => page.getByRole('button', { name: 'Exit full screen' })
const floatingExit = (page) => page.locator('.full-screen-exit')

async function expectConsole(page, shown) {
  for (const pane of ['.layout-header', '.layout-nav']) {
    await expect(page.locator(pane)).toBeVisible({ visible: shown })
  }
}

async function expectFillsWindow(page, locator) {
  await expect
    .poll(async () => {
      const box = await locator.boundingBox()
      const { width, height } = await page.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
      }))
      return box && [box.x, box.y, width - box.width, height - box.height].map(Math.round)
    })
    .toEqual([0, 0, 0, 0])
}

async function openMap(page) {
  await page.goto('/network-maps/604')
  await expect(canvas(page).locator('text', { hasText: 'db-primary' })).toBeVisible()
}

test('a map fills the screen from the toolbar and comes back', async ({ page }) => {
  await openMap(page)
  const before = await canvas(page).boundingBox()
  await enter(page).click()

  await expect(page).toHaveURL(/\/network-maps\/604\?fullscreen=1$/)
  await expectConsole(page, false)
  await expect(page.locator('.network-map-toolbar')).toHaveCount(0)
  await expectFillsWindow(page, main(page))
  expect(await page.evaluate(() => document.fullscreenElement === document.documentElement)).toBe(
    true,
  )
  // The map's own tools stay, and its full-screen button turns into the way out.
  await expect(page.getByRole('button', { name: 'Fit to view' })).toBeVisible()
  await expect(
    page.locator('.zoom-controls').getByRole('button', { name: 'Exit full screen' }),
  ).toBeVisible()
  await expect(floatingExit(page)).toHaveCount(0)

  await exit(page).click()
  await expect(page).toHaveURL(/\/network-maps\/604$/)
  await expectConsole(page, true)
  expect(await page.evaluate(() => document.fullscreenElement)).toBe(null)
  await expect.poll(() => canvas(page).boundingBox()).toEqual(before)
})

test('the navigation reopens the map with the console around it', async ({ page }) => {
  await page.goto('/network-maps/604?fullscreen=1')
  await expectConsole(page, false)
  // The canvas draws the node just above its label.
  const label = await canvas(page).locator('text', { hasText: 'db-primary' }).boundingBox()
  await page.mouse.dblclick(label.x + label.width / 2, label.y - 15)
  await expect(page).toHaveURL(/\/infrastructure\//)
  await expectConsole(page, true)
  await page
    .getByRole('navigation', { name: 'Perspectives' })
    .getByRole('link', { name: /Maps/ })
    .click()
  await expect(page).toHaveURL(/\/network-maps\/604$/)
})

test('another map stays full screen, and Back opens each one as it was', async ({ page }) => {
  await page.goto('/network-maps/604')
  // By attribute: a role locator skips the tree while full screen hides it.
  const tree = page.locator('[role="tree"]')
  await tree.getByText('DC-Alpha Core Topology').click()
  await expect(page).not.toHaveURL(/604/)
  const second = page.url()
  await enter(page).click()
  await expectConsole(page, false)

  // As a drill-down does: a plain route to the other map.
  await tree.getByText('DC-Alpha Layered Map').dispatchEvent('click')
  await expect(page).toHaveURL(/\/network-maps\/604\?fullscreen=1$/)
  await page.goBack()
  await expect(page).toHaveURL(`${second}?fullscreen=1`)
  await page.evaluate(() => history.go(-2))
  await expect(page).toHaveURL(/\/network-maps\/604$/)
  await expectConsole(page, true)
})

test('a map group, with no map to draw, keeps the floating exit', async ({ page }) => {
  await page.goto('/network-maps/599?fullscreen=1')
  await expectConsole(page, false)
  await expect(floatingExit(page)).toBeVisible()
  await exit(page).click()
  await expect(page).toHaveURL(/\/network-maps\/599$/)
  await expectConsole(page, true)
})

test('a link opens a dashboard full screen, and Escape leaves it', async ({ page }) => {
  await page.goto('/dashboards/700?fullscreen=1')
  await settle(page)
  await expectConsole(page, false)
  await expect(page.locator('.canvas-toolbar')).toHaveCount(0)
  await expectFillsWindow(page, main(page))

  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/\/dashboards\/700$/)
  await expectConsole(page, true)
})

test.describe('on a phone, whose browser has no full screen for pages', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('the map fills the window and keeps its exit in reach', async ({ page }) => {
    await page.addInitScript(() => delete Element.prototype.requestFullscreen)
    await openMap(page)
    // A tap scrolls to its target first; a finger cannot, inside a clipped toolbar.
    await expect(enter(page)).toBeInViewport({ ratio: 1 })
    await enter(page).tap()
    await expectConsole(page, false)
    await expect(page.locator('.layout-sidebar-reopen')).toBeHidden()
    await expectFillsWindow(page, main(page))

    await expect(exit(page)).toBeInViewport({ ratio: 1 })
    await exit(page).tap()
    await expect(page).toHaveURL(/\/network-maps\/604$/)
    await expectConsole(page, true)
  })

  test('held sideways, the side tools leave the button free both ways', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 })
    await page.addInitScript(() => delete Element.prototype.requestFullscreen)
    await openMap(page)
    // Tapped without scrolling or waiting, as a finger would.
    const tapCenter = async (locator) => {
      await expect(locator).toBeInViewport({ ratio: 1 })
      const box = await locator.boundingBox()
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
    }
    await tapCenter(enter(page))
    await expectConsole(page, false)
    await tapCenter(exit(page))
    await expect(page).toHaveURL(/\/network-maps\/604$/)
    await expectConsole(page, true)
  })

  test("a dashboard's exit fades, and a tap brings it back", async ({ page }) => {
    await page.addInitScript(() => delete Element.prototype.requestFullscreen)
    await page.goto('/dashboards/700?fullscreen=1')
    await settle(page)
    await expectConsole(page, false)

    await expect(exit(page)).toHaveCSS('opacity', '1')
    await expect(exit(page)).toHaveCSS('opacity', '0')
    await page.touchscreen.tap(195, 700)
    await expect(exit(page)).toHaveCSS('opacity', '1')
    await expect(page).toHaveURL(/\/dashboards\/700\?fullscreen=1$/)
    await exit(page).tap()
    await expect(page).toHaveURL(/\/dashboards\/700$/)
    await expectConsole(page, true)
  })

  test('a dashboard offers it within reach', async ({ page }) => {
    await page.goto('/dashboards/700')
    await expect(enter(page)).toBeInViewport({ ratio: 1 })
  })
})
