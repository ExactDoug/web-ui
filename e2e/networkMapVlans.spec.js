// VLAN overlay on the fixture maps 605 (stripes) and 606 (chips above three VLANs), built in
// mocks/v1/_lib/vlanMaps.js.
import { test, expect } from './fixtures.js'
import { useMocks } from './support.js'

test.skip(!useMocks, 'needs the VLAN fixture maps')

const canvas = (page) => page.locator('.network-map-canvas-wrap')
const links = (page) => canvas(page).locator('[data-vlan-link]')
const panel = (page) => page.getByRole('region', { name: 'VLANs' })
const row = (page, id) => panel(page).getByRole('button', { name: new RegExp(`^${id}\\b`) })
const toggle = (page) => page.getByRole('button', { name: 'VLANs', exact: true })

async function openMap(page, id) {
  await page.goto(`/network-maps/${id}`)
  await expect(links(page).first()).toBeVisible()
}

test('draws a stripe per VLAN with a legend, and turns off', async ({ page }) => {
  await openMap(page, 605)
  await expect(row(page, 10)).toContainText('Staff')
  await expect(panel(page).locator('.vlan-row')).toHaveCount(11)
  // Every link but the one between two devices that report no VLANs.
  await expect(links(page)).toHaveCount(17)
  await expect(canvas(page).locator('[data-vlan-stop="90"]')).toHaveCount(1)
  await expect(canvas(page).locator('[data-vlan-chip]')).toHaveCount(0)

  await toggle(page).click()
  await expect(links(page)).toHaveCount(0)
  await expect(panel(page)).toHaveCount(0)

  await page.reload()
  await expect(canvas(page).locator('text', { hasText: 'core-sw' })).toBeVisible()
  await expect(links(page)).toHaveCount(0)
})

test('one VLAN: the links without it fade, the others keep one color', async ({ page }) => {
  await openMap(page, 605)
  await row(page, 30).click()
  await expect(row(page, 30)).toHaveAttribute('aria-pressed', 'true')
  await expect(canvas(page).locator('[data-vlan-link]:not([opacity])')).toHaveCount(9)
  await expect(canvas(page).locator('[data-vlan="30"].vlan-faded')).toHaveCount(0)

  await panel(page).getByRole('button', { name: 'Show all' }).click()
  await expect(canvas(page).locator('[data-vlan-link]:not([opacity])')).toHaveCount(17)
})

test('trunks above the limit of the map get chips, clear of the port names', async ({ page }) => {
  await openMap(page, 606)
  const chips = canvas(page).locator('[data-vlan-chip]')
  await expect(chips.first()).toBeVisible()

  const boxes = async (locator) => Promise.all((await locator.all()).map((l) => l.boundingBox()))
  const labels = await boxes(canvas(page).locator('.link-label-box'))
  // The rotated ones have loose bounding boxes.
  const level = (await boxes(chips)).filter((box) => box.width > box.height * 2)
  expect(level.length).toBeGreaterThan(3)
  for (const chip of level) {
    const hit = labels.filter(
      (l) =>
        l.x < chip.x + chip.width &&
        chip.x < l.x + l.width &&
        l.y < chip.y + chip.height &&
        chip.y < l.y + l.height,
    )
    expect(hit).toEqual([])
  }
})

test('a map without VLAN data has no VLAN button', async ({ page }) => {
  await page.goto('/network-maps/604')
  await expect(canvas(page).locator('text', { hasText: 'db-primary' })).toBeVisible()
  await expect(toggle(page)).toHaveCount(0)
})

test('the detected data and voice VLAN can be corrected for a whole folder', async ({ page }) => {
  await openMap(page, 605)
  const ports = panel(page).locator('.vlan-panel__ports')
  await expect(ports).toContainText('Detected')
  await expect(ports).toContainText('Data 10')
  await expect(ports).toContainText('Voice 30')

  const thin = canvas(page).locator('.vlan-stripe[stroke-width="2"]')
  // Four phone ports with both VLANs and one PC with data only.
  await expect(thin).toHaveCount(9)

  const puts = []
  page.on('request', (r) => {
    if (r.method() === 'PUT' && r.url().includes('/custom-attributes/')) {
      puts.push([r.url().split('/').at(-1), r.postDataJSON()])
    }
  })
  await ports.getByRole('button', { name: 'Confirm or change' }).click()
  const dialog = page.getByRole('dialog', { name: 'Data and Voice VLAN' })
  await expect(dialog).toContainText('Detected: data 10, voice 30.')
  await dialog.getByRole('combobox', { name: 'Data VLAN' }).click()
  await page.getByRole('option', { name: '20 Printers' }).click()
  await dialog.getByRole('combobox', { name: 'Applies to' }).click()
  await page.getByRole('option', { name: /^Everything in/ }).click()
  await dialog.getByRole('button', { name: 'Save' }).click()

  await expect(dialog).toHaveCount(0)
  await expect(ports).toContainText('Confirmed')
  await expect(ports).toContainText('Data 20')
  // Only the printer is left.
  await expect(thin).toHaveCount(1)
  expect(puts).toEqual([
    ['map.vlanData', { value: '20', inheritable: true }],
    ['map.vlanVoice', { value: '30', inheritable: true }],
  ])

  await ports.getByRole('button', { name: 'Change' }).click()
  await dialog.getByRole('button', { name: 'Use detection' }).click()
  await expect(ports).toContainText('Detected')
  await expect(thin).toHaveCount(9)
})

test('one-end marks can be turned off, and stay off for the map', async ({ page }) => {
  await openMap(page, 605)
  const marks = canvas(page).locator('[data-vlan-stop]')
  await expect(marks).toHaveCount(3)
  await panel(page).getByLabel('Mark one-end VLANs').uncheck()
  await expect(marks).toHaveCount(0)
  await expect(links(page)).toHaveCount(17)

  await page.reload()
  await expect(links(page)).toHaveCount(17)
  await expect(marks).toHaveCount(0)

  await openMap(page, 606)
  await expect(canvas(page).locator('.vlan-absent').first()).toBeVisible()
})

test('a second data VLAN can be added, with a word of warning', async ({ page }) => {
  await openMap(page, 605)
  const ports = panel(page).locator('.vlan-panel__ports')
  const thin = canvas(page).locator('.vlan-stripe[stroke-width="2"]')
  await expect(thin).toHaveCount(9)

  await ports.getByRole('button', { name: 'Confirm or change' }).click()
  const dialog = page.getByRole('dialog', { name: 'Data and Voice VLAN' })
  await dialog.getByRole('button', { name: 'Add another data VLAN' }).click()
  await expect(dialog).toContainText('Not recommended')
  await dialog.locator('.p-multiselect').click()
  await page.getByRole('option', { name: '20 Printers' }).click()
  await dialog.getByText('Ports with only these').click()
  const [request] = await Promise.all([
    page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/map.vlanData')),
    dialog.getByRole('button', { name: 'Save' }).click(),
  ])
  expect(request.postDataJSON().value).toBe('10, 20')

  // The printer joins them.
  await expect(ports).toContainText('Data 20')
  await expect(thin).toHaveCount(10)

  await ports.getByRole('button', { name: 'Change' }).click()
  await dialog.getByRole('button', { name: 'Use detection' }).click()
  await expect(thin).toHaveCount(9)
})

test('a node that gets worse still flashes its links', async ({ page }) => {
  await page.clock.install()
  let worse = false
  // server-sw
  await page.route('**/v1/objects/2090001005', async (route) => {
    const response = await route.fetch()
    const node = await response.json()
    await route.fulfill({ response, json: worse ? { ...node, status: 4 } : node })
  })
  await openMap(page, 605)
  await expect(links(page)).toHaveCount(17)

  worse = true
  // Devices are read again when the user comes back to a page left for a while.
  await page.clock.fastForward('10:00')
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  // Its three links are left to the graph, which draws them red, and then come back.
  await expect(links(page)).toHaveCount(14)
  await expect(links(page)).toHaveCount(17)
})
