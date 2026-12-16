// Saved AI chats in the AI perspective and the drawer, on the fixtures: a live run would spend the
// test server's LLM tokens, and the write guard knows no chats. Seeded chats are only read; a test
// that renames, pins or deletes does it to a chat it asked itself.
import { test, expect } from './fixtures.js'
import { grantAiRight, useMocks } from './support.js'

test.skip(!useMocks, 'asking a real server spends its LLM tokens')

test.beforeEach(async ({ page }) => {
  await grantAiRight(page)
})

const history = (page) => page.getByRole('complementary', { name: 'Chat history' })
const historyRow = (scope, title) => scope.locator('.history-row', { hasText: title })
const transcript = (page) => page.locator('.ai-chat-view .ai-messages')
const header = (page) => page.locator('.ai-chat-view .section-header')
// The closed drawer has buttons of the same names.
const viewButton = (page, name) =>
  page.getByRole('main').getByRole('button', { name, exact: true })

async function ask(page, text) {
  const input = page.locator('.ai-chat-view textarea')
  await input.fill(text)
  await input.press('Enter')
  // The fixtures answer after a short "processing" phase.
  await expect(transcript(page)).toContainText('canned answer', { timeout: 10_000 })
}

test('the saved chats sit beside the chat, pinned first, and open by link', async ({ page }) => {
  await page.goto('/ai/chat')

  await expect(history(page).locator('.history-group-label')).toHaveText(['Pinned', 'Recent'])
  await expect(history(page).locator('.history-title').first()).toHaveText(
    'Weekly capacity review of the access layer',
  )

  const row = historyRow(history(page), 'Core switch uplink flapping')
  await expect(row.locator('a')).toHaveAttribute('href', /\/ai\/chat\?chat=101$/)
  await row.locator('a').click()

  await expect(page).toHaveURL(/\/ai\/chat\?chat=101$/)
  await expect(transcript(page)).toContainText('Why does core-sw-1 keep losing its uplink?')
  await expect(header(page)).toContainText('AI Assistant: Core switch uplink flapping')
  await expect(row).toHaveClass(/active/)
})

test('a new chat is saved after its first answer, then renamed, pinned and deleted', async ({
  page,
}) => {
  await page.goto('/ai/chat?chat=105')
  await expect(transcript(page)).toContainText('branch routers')
  await viewButton(page, 'New chat').click()
  await expect(page).toHaveURL(/\/ai\/chat$/)

  const prompt = `e2e-${Date.now()} why is the backup slow?`
  await ask(page, prompt)

  await expect(page).toHaveURL(/\/ai\/chat\?chat=\d+$/)
  const row = historyRow(history(page), prompt.slice(0, 20))
  await expect(row).toBeVisible()

  await row.locator('a').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Rename...' }).click()
  const dialog = page.getByRole('dialog', { name: 'Rename Chat' })
  await dialog.getByLabel('Title').fill('e2e renamed chat')
  await dialog.getByRole('button', { name: 'Rename' }).click()
  const renamed = historyRow(history(page), 'e2e renamed chat')
  await expect(renamed).toBeVisible()
  await expect(header(page)).toContainText('e2e renamed chat')

  await renamed.locator('a').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Pin' }).click()
  await expect(history(page).locator('.history-group').first()).toContainText('e2e renamed chat')

  await renamed.locator('a').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.locator('.p-confirmdialog').getByRole('button', { name: 'Delete' }).click()

  await expect(renamed).toHaveCount(0)
  await expect(page).toHaveURL(/\/ai\/chat$/)
  await expect(transcript(page)).not.toContainText(prompt)
})

const banner = (page) => page.locator('.ai-chat-binding')

test("an incident's list shows its chats under a chip; New chat leaves for a general chat", async ({
  page,
}) => {
  await page.goto('/ai/chat?incident=12')

  await expect(history(page).locator('.history-scope-chip')).toHaveText('Incident #12')
  await expect(history(page).locator('.history-title')).toHaveText(['Disk space alert on db-02'])
  await expect(history(page).locator('.history-incident')).toHaveCount(0)

  await viewButton(page, 'New chat').click()

  await expect(page).toHaveURL(/\/ai\/chat$/)
  await expect(history(page).locator('.history-scope-chip')).toHaveCount(0)
  await expect(banner(page)).toHaveCount(0)
  await expect(historyRow(history(page), 'Core switch uplink flapping')).toBeVisible()
})

test("the incident chip's remove lists all chats and keeps the open one", async ({ page }) => {
  await page.goto('/ai/chat?incident=12&chat=102')
  await expect(transcript(page)).toContainText('replication slot')

  await history(page).getByRole('link', { name: 'Show all chats' }).click()

  await expect(page).toHaveURL(/\/ai\/chat\?chat=102$/)
  await expect(transcript(page)).toContainText('replication slot')
  await expect(banner(page)).toContainText('incident #12')
  await expect(historyRow(history(page), 'Core switch uplink flapping')).toBeVisible()
})

test('a chat about an incident opens in the general list and starts another one about it', async ({
  page,
}) => {
  await page.goto('/ai/chat')
  const row = historyRow(history(page), 'Disk space alert on db-02')
  await expect(row.locator('.history-incident')).toHaveText('#12')
  await expect(row.locator('a')).toHaveAttribute('href', /\/ai\/chat\?chat=102$/)

  await row.locator('a').click()
  await expect(banner(page)).toContainText('incident #12')
  await expect(historyRow(history(page), 'Core switch uplink flapping')).toBeVisible()

  await banner(page).getByRole('button', { name: 'New chat about this incident' }).click()

  await expect(page).toHaveURL(/\/ai\/chat$/)
  await expect(transcript(page)).not.toContainText('replication slot')
  await expect(banner(page)).toContainText('incident #12')
  await expect(page.locator('.ai-chat-view textarea')).toHaveAttribute(
    'placeholder',
    'Ask about this incident...',
  )
})

test('the drawer opens a saved chat in place, and hands it to the AI perspective', async ({
  page,
}) => {
  await page.goto('/alarms')
  await page.getByRole('button', { name: 'AI Assistant' }).click()
  const drawer = page.locator('.ai-chat-panel.is-open')

  await drawer.getByRole('button', { name: 'Chat history' }).click()
  await historyRow(drawer, 'Weekly capacity review').locator('button.history-row-main').click()
  await expect(drawer.locator('.ai-messages')).toContainText('access-sw-17')

  await drawer.getByRole('link', { name: 'Open in AI perspective' }).click()

  await expect(page).toHaveURL(/\/ai\/chat\?chat=103$/)
  await expect(page.locator('.ai-chat-panel.is-open')).toHaveCount(0)
  await expect(transcript(page)).toContainText('access-sw-17')
})

test.describe('at 760 px', () => {
  test.use({ viewport: { width: 760, height: 900 } })

  test('the saved chats cover the chat only when asked, and close after a pick', async ({
    page,
  }) => {
    await page.goto('/ai/chat')
    await expect(page.locator('.ai-chat-view textarea')).toBeVisible()
    await expect(history(page)).toHaveCount(0)

    await viewButton(page, 'Chat history').click()
    await expect(history(page)).toHaveClass(/is-overlay/)

    await historyRow(history(page), 'Disk space alert on db-02').locator('a').click()
    await expect(history(page)).toHaveCount(0)
    await expect(transcript(page)).toContainText('replication slot')
  })
})
