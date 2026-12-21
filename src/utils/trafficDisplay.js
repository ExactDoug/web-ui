/**
 * Traffic analyzer data (observation points, traffic observers): tables read live through the
 * server, as rows keyed by column name, and the figures shown from them.
 */

/** Columns of traffic tables that hold numbers (the server sends every cell as a string). */
const NUMERIC_TYPES = new Set([
  'int32',
  'uint32',
  'int64',
  'uint64',
  'counter32',
  'counter64',
  'float',
])

/**
 * @param {object|null|undefined} table - `Table` as the WebAPI serializes it
 * @returns {{ columns: Array<{ name: string, label: string, numeric: boolean,
 *   instance: boolean }>, rows: object[] }} each row keyed by column name, numeric cells as
 *   numbers, plus an `id` built from the instance columns
 */
export function tableRecords(table) {
  const columns = (table?.columns ?? []).map((c) => ({
    name: c.name,
    label: c.displayName || c.name,
    numeric: NUMERIC_TYPES.has(c.dataType),
    instance: !!c.instanceColumn,
  }))
  const instanceNames = columns.filter((c) => c.instance).map((c) => c.name)
  const seen = new Map()
  const rows = (table?.data ?? []).map((raw, index) => {
    const row = {}
    columns.forEach((column, i) => {
      const value = raw.values?.[i]?.value ?? null
      row[column.name] = column.numeric ? toNumber(value) : value
    })
    const key = instanceNames.length ? instanceNames.map((n) => row[n]).join('\u0001') : index
    // Instance columns are not unique for every analyzer; a repeat gets a suffix.
    const count = seen.get(key) ?? 0
    seen.set(key, count + 1)
    row.id = count ? `${key}#${count}` : String(key)
    return row
  })
  return { columns, rows }
}

/**
 * @param {*} value
 * @returns {number|null}
 */
export function toNumber(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function scaled(value, units, suffix) {
  for (const [factor, prefix] of units) {
    if (value >= factor) return `${(value / factor).toFixed(1)} ${prefix}${suffix}`
  }
  return null
}

const DECIMAL_UNITS = [
  [1e12, 'T'],
  [1e9, 'G'],
  [1e6, 'M'],
  [1e3, 'K'],
]

/**
 * Decimal multipliers, as the traffic analyzer reports volumes.
 *
 * @param {number|string|null} bytes
 * @returns {string} '—' without a value
 */
export function formatBytes(bytes) {
  const value = toNumber(bytes)
  if (value == null) return '—'
  return scaled(value, DECIMAL_UNITS, 'B') ?? `${Math.round(value)} B`
}

/**
 * @param {number|string|null} bps - bits per second
 * @returns {string} '—' without a value
 */
export function formatBps(bps) {
  const value = toNumber(bps)
  if (value == null) return '—'
  return scaled(value, DECIMAL_UNITS, 'bps') ?? `${Math.round(value)} bps`
}

/**
 * @param {number|string|null} value
 * @returns {string} grouped integer, '—' without a value
 */
export function formatCount(value) {
  const number = toNumber(value)
  return number == null ? '—' : Math.round(number).toLocaleString()
}

/**
 * Largest entries of a breakdown table, the rest summed into one "Rest" entry, as the legacy
 * console charts them. Rows without volume are left out.
 *
 * @param {object[]} rows - from `tableRecords`
 * @param {string} labelField
 * @param {string[]} valueFields - summed per row
 * @param {number} maxItems - including the "Rest" entry
 * @returns {Array<{ label: string, value: number, rest?: boolean }>}
 */
export function breakdownItems(rows, labelField, valueFields, maxItems) {
  const items = (rows ?? [])
    .map((row) => ({
      label: String(row[labelField] ?? ''),
      value: valueFields.reduce((sum, field) => sum + (toNumber(row[field]) ?? 0), 0),
    }))
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value)
  if (items.length <= maxItems) return items
  const rest = items.slice(maxItems - 1).reduce((sum, item) => sum + item.value, 0)
  return [...items.slice(0, maxItems - 1), { label: 'Rest', value: rest, rest: true }]
}

/** ObservationPoint `pointState`. */
const POINT_STATES = { 0: 'Unknown', 1: 'Active', 2: 'Inactive' }

/** @param {number} state */
export function pointStateLabel(state) {
  return POINT_STATES[state] ?? 'Unknown'
}

/**
 * @param {number} samplingRate - 0 unknown, 1 unsampled, N for 1:N
 * @returns {string}
 */
export function samplingRateLabel(samplingRate) {
  if (!samplingRate) return ''
  return samplingRate === 1 ? 'unsampled' : `1:${samplingRate}`
}

/** TrafficObserver `connectionState`. */
const CONNECTION_STATES = { 1: 'Connected', 2: 'Unreachable', 3: 'Authentication failure' }

/** @param {number} state */
export function connectionStateLabel(state) {
  return CONNECTION_STATES[state] ?? 'Unknown'
}

/** TrafficObserver `capabilities` keys, in the order the legacy console lists them. */
export const OBSERVER_CAPABILITIES = [
  { key: 'pointL7Breakdown', label: 'point L7' },
  { key: 'pointTopTalkers', label: 'top talkers' },
  { key: 'pointDscpBreakdown', label: 'DSCP' },
  { key: 'pointConversations', label: 'conversations' },
  { key: 'hostL7Breakdown', label: 'host L7' },
  { key: 'hostPeers', label: 'host peers' },
  { key: 'authoritativeHostSet', label: 'authoritative host set' },
  { key: 'historicalTimeseries', label: 'historical timeseries' },
  { key: 'syncHostAliases', label: 'host alias sync' },
]

/**
 * @param {object|null|undefined} observer - adapted TrafficObserver
 * @param {string} capability - an `OBSERVER_CAPABILITIES` key
 * @returns {boolean|null} null while the observer is not known
 */
export function observerHas(observer, capability) {
  if (!observer) return null
  return !!observer.capabilities?.[capability]
}

/**
 * Node records: `<point id>:<host key>`.
 *
 * @param {string|null|undefined} instance
 * @returns {{ pointId: number, hostKey: string } | null}
 */
export function parseHostInstance(instance) {
  const separator = instance ? instance.indexOf(':') : -1
  if (separator <= 0) return null
  const pointId = Number(instance.slice(0, separator))
  if (!Number.isInteger(pointId) || pointId <= 0) return null
  return { pointId, hostKey: instance.slice(separator + 1) }
}
