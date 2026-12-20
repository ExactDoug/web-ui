// A board laid out as legacy saves it (spans, no positions), rearranged in edit mode and saved.
// Legacy ignores gridX/gridY and places widgets in stored order by their spans, so the saved order
// has to give it the layout the console shows.
import { test, expect } from './fixtures.js'
import { useMocks } from './support.js'

test.skip(useMocks, 'saves to a board it makes on the server')

const DASHBOARD_ROOT = 7
const COLD_LOAD = { timeout: 30_000 }

const toolbarButton = (page, name) =>
  page.locator('.canvas-toolbar').getByRole('button', { name, exact: true })

const item = (page, title) =>
  page
    .locator('.widget-title', { hasText: new RegExp(`^${title}$`) })
    .first()
    .locator('xpath=ancestor::div[contains(concat(" ", @class, " "), " static-grid-item ")][1]')

const centre = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })

/** Presses at `from`, moves to `to` in steps (past the drag threshold), and stays pressed. */
async function pressAndMove(page, from, to) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 })
  await page.mouse.move(to.x, to.y, { steps: 5 })
}

/**
 * Where legacy puts elements (DashboardLayout.createGrid): in stored order, each in the first
 * free cells from where the last one ended.
 */
function legacyFlow(elements, columns) {
  const used = new Set()
  const freeAtEnd = (row) => {
    let i = columns - 1
    while (i >= 0 && !used.has(`${row}:${i}`)) i--
    return columns - i - 1
  }
  let x = 0
  let y = 0
  return elements.map(({ horizontalSpan: w, verticalSpan: h }) => {
    let free = 0
    for (let j = x; j < columns && free < w; j++) {
      if (!used.has(`${y}:${j}`)) {
        free++
      } else {
        free = 0
        x = j + 1
        if (x === columns) {
          x = 0
          y++
          j = -1
        }
      }
    }
    if (free < w) {
      while (freeAtEnd(y) < w) y++
      x = 0
    }
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) used.add(`${r}:${c}`)
    const placed = { x, y }
    x += w
    if (x === columns) {
      x = 0
      y++
    }
    return placed
  })
}

const alarmViewer = (title, horizontalSpan) => ({
  type: 11,
  data: { title, objectId: 0, severityFilter: 31, stateFilter: 15 },
  layout: { horizontalSpan, verticalSpan: 1 },
})

test('a rearranged board is saved in an order legacy lays out the same way', async ({
  page,
  server,
}) => {
  const dashboard = await server.createObject('Dashboard', DASHBOARD_ROOT, 'grid')
  await server.write('PUT', `/v1/objects/${dashboard.id}/dashboard`, {
    numColumns: 4,
    scrollable: true,
    elements: [alarmViewer('Alpha', 2), alarmViewer('Bravo', 2), alarmViewer('Charlie', 4)],
  })

  await page.goto(`/dashboards/${dashboard.id}`)
  await expect(item(page, 'Charlie')).toBeVisible(COLD_LOAD)
  await toolbarButton(page, 'Edit').click()
  await expect(toolbarButton(page, 'Save')).toBeVisible()

  // Charlie, a full row below the other two, dragged by its header to the top.
  const alpha = await item(page, 'Alpha').boundingBox()
  const header = await item(page, 'Charlie').locator('.widget-header').boundingBox()
  const grab = centre(header)
  await pressAndMove(page, grab, { x: alpha.x + (grab.x - header.x), y: alpha.y + header.height / 2 })
  await page.mouse.up()
  await expect
    .poll(async () => (await item(page, 'Alpha').boundingBox()).y)
    .toBeGreaterThan(alpha.y + alpha.height / 2)

  // Then one column narrower by its corner.
  const charlie = item(page, 'Charlie')
  const wide = await charlie.boundingBox()
  const column = (wide.width + 8) / 4
  const corner = centre(await charlie.locator('.grid-item-resizer').boundingBox())
  await pressAndMove(page, corner, { x: corner.x - column, y: corner.y })
  await page.mouse.up()
  await expect
    .poll(async () => Math.abs((await charlie.boundingBox()).width - (wide.width - column)))
    .toBeLessThanOrEqual(1)

  const saved = page.waitForResponse(
    (r) =>
      r.url().endsWith(`/v1/objects/${dashboard.id}/dashboard`) && r.request().method() === 'PUT',
  )
  await toolbarButton(page, 'Save').click()
  expect((await saved).ok()).toBe(true)
  await expect(toolbarButton(page, 'Edit')).toBeVisible()

  const stored = await server.read(`/v1/objects/${dashboard.id}`)
  const elements = (stored.elements ?? []).map((e) => {
    const data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data
    const layout = typeof e.layout === 'string' ? JSON.parse(e.layout) : e.layout
    return { title: data.title, ...layout }
  })
  expect(elements.map((e) => e.title)).toEqual(['Charlie', 'Alpha', 'Bravo'])
  expect(elements[0].horizontalSpan).toBe(3)
  expect(legacyFlow(elements, stored.numColumns ?? 4)).toEqual(
    elements.map((e) => ({ x: e.gridX, y: e.gridY })),
  )
})
