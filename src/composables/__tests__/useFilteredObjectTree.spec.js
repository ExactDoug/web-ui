// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { ref } from 'vue'
import { useFilteredObjectTree } from '../useFilteredObjectTree'

const TREE = [
  {
    id: 2,
    name: 'Sites',
    class: 'AssetGroup',
    children: [
      {
        id: 5,
        name: 'Riga',
        class: 'AssetGroup',
        children: [{ id: 7, name: 'Core switch', class: 'Asset' }],
      },
    ],
  },
  { id: 9, name: 'Spare parts', class: 'AssetGroup', children: [] },
]

function setup(text = '', own = ['9']) {
  const filterText = ref(text)
  const expandedIds = ref(new Set(own))
  return { filterText, expandedIds, ...useFilteredObjectTree(TREE, filterText, expandedIds) }
}

describe('useFilteredObjectTree', () => {
  it('draws the tree with the user expansion alone while nothing is filtered', () => {
    const { shownExpandedIds, expandedIds } = setup()
    expect(shownExpandedIds.value).toBe(expandedIds.value)
  })

  it('opens every parent of a match on top of the user expansion', () => {
    const { shownExpandedIds, filteredTree } = setup('core')
    expect([...shownExpandedIds.value].sort()).toEqual(['2', '2-5', '9'])
    expect(filteredTree.value.map((node) => node.id)).toEqual([2])
  })

  it('leaves the user set alone, so clearing the filter restores it', () => {
    const { filterText, shownExpandedIds, expandedIds } = setup('core')
    expect(shownExpandedIds.value.has('2-5')).toBe(true)
    expect([...expandedIds.value]).toEqual(['9'])

    filterText.value = ''
    expect([...shownExpandedIds.value]).toEqual(['9'])
  })

  it('follows the user toggling a row while a filter is on', () => {
    const { shownExpandedIds, expandedIds } = setup('core')
    expandedIds.value = new Set(['9', '42'])
    expect(shownExpandedIds.value.has('42')).toBe(true)
  })
})
