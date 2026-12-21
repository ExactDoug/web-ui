// A page left open keeps the code it loaded; coming back to it offers the build now served.
import { test, expect } from './fixtures.js'
import { settle } from './support.js'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

const comeBack = (page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

test('offers a newly served build once and reloads into it', async ({ page }) => {
  let checks = 0
  let served = (html) => html
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch()
      checks += 1
      await route.fulfill({ response, body: served(await response.text()) })
    },
  )
  const toast = page.getByRole('status').filter({ hasText: 'A new version is available' })

  await page.goto('/alarms')
  await settle(page)
  await expect.poll(() => checks).toBe(1)
  await comeBack(page)
  await expect.poll(() => checks).toBe(2)
  await expect(toast).toBeHidden()

  served = (html) => html.replace('<meta charset', '<meta name="build" content="2"><meta charset')
  await comeBack(page)
  await expect(toast).toBeVisible()
  const box = await toast.boundingBox()
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)

  await toast.getByRole('button', { name: 'Later' }).click()
  await expect(toast).toBeHidden()
  await comeBack(page)
  await expect.poll(() => checks).toBe(4)
  await expect(toast).toBeHidden()

  served = (html) => html.replace('<meta charset', '<meta name="build" content="3"><meta charset')
  await comeBack(page)
  await expect(toast).toBeVisible()
  served = (html) => html
  const reloaded = page.waitForEvent('load')
  await toast.getByRole('button', { name: 'Reload' }).click()
  await reloaded
  await expect(page).toHaveURL(/\/alarms$/)
  await expect(toast).toBeHidden()
})
