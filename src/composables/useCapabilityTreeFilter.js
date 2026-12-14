import { computed, toValue } from 'vue'
import { useObjectQuery } from '@/queries/useObjectQueries'
import { findCapability } from '@/utils/nodeCapabilities'
import { compileObjectFilter } from '@/utils/objectQueryScript'

/**
 * The object tree filter's `cap:` tokens. Tree rows carry no capabilities, so one object query
 * returns the nodes that have every capability named; several tokens narrow, like other tokens.
 *
 * @param {import('vue').MaybeRefOrGetter<{ tokens?: Array<{ key: string, value: string|null }> }>} filterState
 */
export function useCapabilityTreeFilter(filterState) {
  const values = computed(() =>
    (toValue(filterState)?.tokens ?? [])
      .filter((token) => token.key === 'cap')
      .map((token) => token.value ?? ''),
  )

  /** Typed rather than picked from the list, and not a capability. */
  const unknownValues = computed(() => values.value.filter((value) => !findCapability(value)))

  const request = computed(() => {
    if (values.value.length === 0 || unknownValues.value.length > 0) return {}
    const keys = [...new Set(values.value.map((value) => findCapability(value).key))]
    return { query: compileObjectFilter({ withCapabilities: keys }).script }
  })

  const { data, isLoading, error } = useObjectQuery(request)

  const matchingIds = computed(() => new Set((data.value ?? []).map((row) => row.object?.id)))

  /** @param {{ id: number }} node */
  function matches(node) {
    return unknownValues.value.length === 0 && matchingIds.value.has(node.id)
  }

  return { loading: isLoading, error, unknownValues, matches }
}
