import { computed, toValue } from 'vue'
import { filterObjectTree } from '@/utils/objectTreeSort'

/**
 * A sidebar tree filtered by name, and the paths to draw it expanded: the user's own plus every
 * parent of a match. Those are not written to the user's set, so clearing the filter restores it.
 *
 * @param {import('vue').MaybeRefOrGetter<Array<object>>} tree
 * @param {import('vue').MaybeRefOrGetter<string>} text
 * @param {import('vue').MaybeRefOrGetter<Set<string>>} expandedIds - the user's expanded paths
 */
export function useFilteredObjectTree(tree, text, expandedIds) {
  const filtered = computed(() => {
    const expandPaths = new Set()
    const nodes = filterObjectTree(toValue(tree), toValue(text), expandPaths)
    return { nodes, expandPaths }
  })

  const filteredTree = computed(() => filtered.value.nodes)

  const shownExpandedIds = computed(() => {
    const own = toValue(expandedIds)
    const { expandPaths } = filtered.value
    return expandPaths.size > 0 ? new Set([...own, ...expandPaths]) : own
  })

  return { filteredTree, shownExpandedIds }
}
