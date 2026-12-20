// Dashboard edit mode on the view-mode grid, on real pointer events over the demo board "Widget
// Showcase" (scrollable, so its rows are sized from the widgets). Nothing is saved.
import { test, expect } from './fixtures.js'
import { useMocks } from './support.js'

test.skip(!useMocks, 'works on the demo dashboards of the fixtures')

const WIDGET_SHOWCASE = 703

const toolbarButton = (page, name) =>
  page.locator('.canvas-toolbar').getByRole('button', { name, exact: true })

// The board embeds a dashboard with the same widgets further down: the first title is the board's.
const item = (page, title) =>
  page
    .locator('.widget-title', { hasText: new RegExp(`^${title}$`) })
    .first()
    .locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " static-grid-item ")][1]')

async function box(locator) {
  return locator.boundingBox()
}

async function openShowcase(page) {
  await page.goto(`/dashboards/${WIDGET_SHOWCASE}`)
  await expect(item(page, 'Active Alarms')).toBeVisible()
}

async function edit(page) {
  await toolbarButton(page, 'Edit').click()
  await expect(toolbarButton(page, 'Save')).toBeVisible()
}

/** Presses at `from`, moves to `to` in steps (past the drag threshold), and stays pressed. */
async function pressAndMove(page, from, to) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 })
  await page.mouse.move(to.x, to.y, { steps: 5 })
}

const centre = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })

test('edit mode keeps the rows as tall as in view mode', async ({ page }) => {
  await openShowcase(page)
  const viewed = await box(item(page, 'Active Alarms'))

  await edit(page)

  const edited = await box(item(page, 'Active Alarms'))
  expect(Math.abs(edited.height - viewed.height)).toBeLessThanOrEqual(1)
  await expect(page.getByText('Rows are evenly sized while editing')).toHaveCount(0)
})

test('dragging a widget over another pushes that one aside, and Discard puts it back', async ({
  page,
}) => {
  await openShowcase(page)
  await edit(page)
  const target = await box(item(page, 'Infrastructure Services'))
  const dragged = item(page, 'db-cluster')
  const header = await box(dragged.locator('.widget-header'))
  const grabOffset = centre(header).x - header.x

  await pressAndMove(page, centre(header), {
    x: target.x + grabOffset,
    y: centre(header).y,
  })

  // While the pointer is down the rows keep fixed heights and a placeholder marks the drop cell.
  const placeholder = page.locator('.grid-placeholder')
  await expect(placeholder).toBeVisible()
  await expect.poll(async () => (await box(placeholder)).x).toBeCloseTo(target.x, 0)
  const tracks = await page
    .locator('.static-grid')
    .evaluate((grid) => grid.style.gridTemplateRows.split(' '))
  expect(tracks.every((track) => track.endsWith('px'))).toBe(true)

  await page.mouse.up()

  await expect(placeholder).toHaveCount(0)
  await expect.poll(async () => (await box(dragged)).x).toBeCloseTo(target.x, 0)
  await expect
    .poll(async () => (await box(item(page, 'Infrastructure Services'))).y)
    .toBeGreaterThan(target.y + target.height / 2)

  // Back in view mode the title label loses its 1 px dashed edit border, top and bottom.
  await toolbarButton(page, 'Discard').click()
  await expect
    .poll(async () => Math.abs((await box(item(page, 'Infrastructure Services'))).y - target.y))
    .toBeLessThanOrEqual(2)
})

test('the corner handle widens a widget by whole columns', async ({ page }) => {
  await openShowcase(page)
  await edit(page)
  const widget = item(page, 'Infrastructure Services')
  const before = await box(widget)
  // Three columns and the two gaps between them.
  const column = (before.width + 8) / 3
  const corner = await box(widget.locator('.grid-item-resizer'))

  await pressAndMove(page, centre(corner), { x: centre(corner).x + column, y: centre(corner).y })
  await page.mouse.up()

  await expect
    .poll(async () => Math.abs((await box(widget)).width - (before.width + column)))
    .toBeLessThanOrEqual(1)
  await toolbarButton(page, 'Discard').click()
})
