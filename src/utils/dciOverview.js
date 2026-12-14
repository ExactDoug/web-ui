import { DCF_SHOW_IN_OBJECT_OVERVIEW } from '@/composables/useDciFlags'
import { displayDciValue } from '@/utils/dciFormat'
import { liveThresholdInfo } from '@/utils/dciThresholdUtils'
import { getDciCollectionErrorInfo, getDciStatusInfo } from '@/utils/objectUtils'
import { formatDateTimeWithSeconds } from '@/utils/timeFormat'

/**
 * The DCIs the Status view lists under Last Values, as the legacy overview does: marked for the
 * overview, active, single values with something collected, sorted by description.
 *
 * @param {object[] | null | undefined} values - adapted current-value rows
 * @returns {object[]}
 */
export function overviewDciValues(values) {
  return (values ?? [])
    .filter(
      (dci) =>
        (dci.flags & DCF_SHOW_IN_OBJECT_OVERVIEW) !== 0 &&
        !dci.isTable &&
        !dci.noValue &&
        getDciStatusInfo(dci.status).id === 'active',
    )
    .sort((a, b) =>
      (a.description ?? '').localeCompare(b.description ?? '', undefined, { sensitivity: 'base' }),
    )
}

// A never-collected value carries the Unix epoch.
function collectedAt(timestamp) {
  if (!timestamp || new Date(timestamp).getFullYear() <= 1970) return null
  return formatDateTimeWithSeconds(timestamp)
}

/**
 * One Last Values row. As in Live Data, a collection error replaces the value.
 *
 * @param {object} dci - adapted current-value row
 * @param {string | null} [mappedValue] - from useDciValueMapping
 * @returns {{ id: number, description: string, text: string, empty: boolean,
 *   error: { text: string, severity: string } | null, severity: number | null,
 *   tooltip: string }} `severity` is the fired threshold's
 */
export function lastValueRow(dci, mappedValue = null) {
  const empty = dci.value === '' || dci.value == null
  const value = empty ? '-' : displayDciValue({ ...dci, mappedValue })
  const valueLine = mappedValue != null && !empty ? `${value} (raw value: ${dci.value})` : value

  const count = dci.errorCount ?? 0
  const error = count > 0 ? getDciCollectionErrorInfo(dci.lastCollectionError) : null
  const lines = error
    ? [
        `${error.text} - ${count} collection error${count > 1 ? 's' : ''}`,
        `Last value: ${valueLine}`,
      ]
    : [valueLine]

  const fired = liveThresholdInfo(dci)
  const threshold = fired?.kind === 'active' ? fired : null
  if (threshold) {
    lines.push(`Threshold: ${threshold.text}`)
    if (threshold.message) lines.push(threshold.message)
  }

  const collected = collectedAt(dci.timestamp)
  if (collected) lines.push(`Collected ${collected}`)

  return {
    id: dci.id,
    description: dci.description ?? dci.name ?? '',
    text: error ? error.text : value,
    empty: !error && empty,
    error: error && { text: error.text, severity: error.severity },
    severity: threshold ? threshold.severity : null,
    tooltip: lines.join('\n'),
  }
}
