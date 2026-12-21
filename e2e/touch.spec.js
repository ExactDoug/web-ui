// Touch-screen styles in a real browser: jsdom matches no `pointer: coarse` query and computes no
// font sizes. iOS Safari zooms into a focused field under 16px and stays zoomed.
import { devices } from '@playwright/test'
import { test, expect } from './fixtures.js'

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

/** The script library with a script open: a text field and a script editor, both under 16px. */
async function openScript(page) {
  await page.goto('/configuration/script-library')
  await page.getByText('HealthCheck', { exact: true }).first().click()
  await expect(page.locator('.cm-editor').first()).toBeVisible()
}

const fieldSizes = (page) =>
  page
    .locator('input.p-inputtext:visible, .cm-content:visible')
    .evaluateAll((els) => els.map((el) => parseFloat(getComputedStyle(el).fontSize)))

test.describe('on a touch screen', () => {
  test.use(PHONE)

  // iOS decides on the focused element: the editor's contenteditable `.cm-content`.
  test('text fields and the script editor use at least 16px text', async ({ page }) => {
    await openScript(page)
    const sizes = await fieldSizes(page)
    expect(sizes.length).toBeGreaterThan(1)
    for (const size of sizes) expect(size).toBeGreaterThanOrEqual(16)
  })

  test('the page keeps its pinch zoom', async ({ page }) => {
    await page.goto('/alarms')
    await expect(page.locator('#app > *').first()).toBeAttached()
    await expect(page.locator('meta[name="viewport"]')).toHaveCount(1)
    await expect(page.locator('meta[name="viewport"]')).not.toHaveAttribute(
      'content',
      /maximum-scale/,
    )
  })

  test('a double tap does not zoom the page', async ({ page }) => {
    await page.goto('/alarms')
    const touchAction = await page.evaluate(
      () => getComputedStyle(document.documentElement).touchAction,
    )
    expect(touchAction).toBe('manipulation')
  })
})

test.describe('on an iPhone', () => {
  test.use({ ...PHONE, userAgent: devices['iPhone 15'].userAgent })

  test('the last viewport tag caps the zoom iOS applies to a tapped field', async ({ page }) => {
    await page.goto('/alarms')
    await expect(page.locator('meta[name="viewport"]').last()).toHaveAttribute(
      'content',
      /maximum-scale=1(\.0)?(,|$)/,
    )
  })
})

test('with a mouse, the script editor keeps its smaller text', async ({ page }) => {
  await openScript(page)
  const editorPx = await page
    .locator('.cm-content')
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  expect(editorPx).toBeLessThan(16)
})
