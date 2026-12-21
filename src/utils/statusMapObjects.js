// The flat layouts and the toolbar's object count read the same list. A subtree reports an
// object once per parent it sits under.

/**
 * Parents before their children, each id once.
 *
 * @param {Array} tree - subtree nodes, each with optional `children`
 * @returns {Array}
 */
export function flattenUnique(tree) {
  const seen = new Set()
  const result = []
  const visit = (nodes) => {
    for (const node of nodes ?? []) {
      if (!seen.has(node.id)) {
        seen.add(node.id)
        result.push(node)
      }
      if (node.children?.length) visit(node.children)
    }
  }
  visit(tree)
  return result
}

/**
 * A sorted copy: `status` puts the highest status value first (then name).
 *
 * @param {Array} objects
 * @param {'status'|'name'} sortBy
 * @returns {Array}
 */
export function sortStatusMapObjects(objects, sortBy) {
  const byName = (a, b) => a.name.localeCompare(b.name)
  if (sortBy === 'status') {
    return [...objects].sort((a, b) => (b.status ?? 5) - (a.status ?? 5) || byName(a, b))
  }
  return [...objects].sort(byName)
}

/** Legacy ObjectStatusChartElement.filterObject */
const STATUS_CHART_CLASSES = new Set(['Node', 'MobileDevice', 'Sensor', 'AccessPoint'])

/** Normal to Unknown; Unmanaged, Disabled and Testing are left out, as legacy does. */
const STATUS_CHART_STATUSES = [0, 1, 2, 3, 4, 5]

/**
 * The status chart's bars: devices anywhere under the root, each once, per status.
 *
 * @param {Array|undefined} tree - subtree nodes, the root left out
 * @returns {Array<{ status: number, count: number }>} all six statuses, in order
 */
export function countDeviceStatuses(tree) {
  const counts = new Map(STATUS_CHART_STATUSES.map((status) => [status, 0]))
  for (const object of flattenUnique(tree ?? [])) {
    if (STATUS_CHART_CLASSES.has(object.class) && counts.has(object.status)) {
      counts.set(object.status, counts.get(object.status) + 1)
    }
  }
  return STATUS_CHART_STATUSES.map((status) => ({ status, count: counts.get(status) }))
}
