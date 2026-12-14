// Filtering a sidebar tree other than Infrastructure opens the groups above a match. The spec
// serves its own Templates tree, so it runs the same on a server and on the fixtures.
import { test, expect } from './fixtures.js'

const GROUP = 990001
const SUBGROUP = 990002
const TEMPLATE = 990003

const entry = (id, name, objectClass, children) => ({
  id,
  name,
  class: objectClass,
  alias: '',
  category: 0,
  status: 0,
  isInMaintenanceMode: false,
  isMaintenanceApplicable: false,
  ...(children ? { children } : {}),
})

const TREE = [
  entry(GROUP, 'e2e-filter-group', 'TemplateGroup', [
    entry(SUBGROUP, 'e2e-filter-subgroup', 'TemplateGroup', [
      entry(TEMPLATE, 'e2e-filter-needle', 'Template'),
    ]),
  ]),
]

const row = (page, path) => page.locator(`.tree-node-row[data-path="${path}"]`)
const filter = (page) => page.getByRole('combobox', { name: 'Filter templates...' })

test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }))

test('a match opens every group above it, and clearing the filter closes them again', async ({
  page,
}) => {
  await page.route(/\/api\/v1\/objects\/\d+\/sub-tree/, (route) => route.fulfill({ json: TREE }))
  await page.goto('/templates')

  const group = row(page, `${GROUP}`)
  const needle = row(page, `${GROUP}-${SUBGROUP}-${TEMPLATE}`)
  await expect(group).toHaveAttribute('aria-expanded', 'false')
  await expect(needle).toHaveCount(0)

  await filter(page).fill('needle')
  await expect(needle).toBeVisible()
  await expect(group).toHaveAttribute('aria-expanded', 'true')
  await expect(row(page, `${GROUP}-${SUBGROUP}`)).toHaveAttribute('aria-expanded', 'true')

  await filter(page).fill('')
  await expect(group).toHaveAttribute('aria-expanded', 'false')
  await expect(needle).toHaveCount(0)
})
