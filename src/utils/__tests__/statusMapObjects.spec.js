// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { countDeviceStatuses, flattenUnique, sortStatusMapObjects } from '@/utils/statusMapObjects'

// The same node under two containers, the way a subtree reports a shared child.
const TREE = [
  {
    id: 1,
    name: 'Servers',
    status: 0,
    children: [
      { id: 10, name: 'db', status: 4 },
      { id: 11, name: 'app', status: 2 },
    ],
  },
  {
    id: 2,
    name: 'Critical',
    status: 4,
    children: [{ id: 10, name: 'db', status: 4 }],
  },
]

describe('flattenUnique', () => {
  it('lists every object once, parents before their children', () => {
    expect(flattenUnique(TREE).map((o) => o.id)).toEqual([1, 10, 11, 2])
  })

  it('handles an empty or missing tree', () => {
    expect(flattenUnique([])).toEqual([])
    expect(flattenUnique(undefined)).toEqual([])
  })
})

describe('sortStatusMapObjects', () => {
  const objects = flattenUnique(TREE)

  it('puts the worst status first, then orders by name', () => {
    expect(sortStatusMapObjects(objects, 'status').map((o) => o.name)).toEqual([
      'Critical',
      'db',
      'app',
      'Servers',
    ])
  })

  it('orders by name', () => {
    expect(sortStatusMapObjects(objects, 'name').map((o) => o.name)).toEqual([
      'app',
      'Critical',
      'db',
      'Servers',
    ])
  })

  it('leaves the input order alone', () => {
    sortStatusMapObjects(objects, 'name')
    expect(objects.map((o) => o.id)).toEqual([1, 10, 11, 2])
  })
})

describe('countDeviceStatuses', () => {
  const node = (id, status, extra = {}) => ({ id, class: 'Node', name: `n${id}`, status, ...extra })

  it('counts devices anywhere under the root, each once, in all six statuses', () => {
    // A container of two ATMs, one of them also under a second container.
    const shared = node(3, 3)
    const tree = [
      { id: 1, class: 'Container', status: 4, children: [node(2, 2), shared] },
      { id: 4, class: 'Container', status: 3, children: [shared] },
    ]
    expect(countDeviceStatuses(tree)).toEqual([
      { status: 0, count: 0 },
      { status: 1, count: 0 },
      { status: 2, count: 1 },
      { status: 3, count: 1 },
      { status: 4, count: 0 },
      { status: 5, count: 0 },
    ])
  })

  it('leaves out other classes and statuses past Unknown, as legacy does', () => {
    const tree = [
      node(1, 0, { children: [{ id: 2, class: 'Interface', status: 4 }] }),
      { id: 3, class: 'Sensor', status: 1 },
      { id: 4, class: 'AccessPoint', status: 4 },
      { id: 5, class: 'MobileDevice', status: 5 },
      node(6, 6),
    ]
    expect(countDeviceStatuses(tree).map((i) => i.count)).toEqual([1, 1, 0, 0, 1, 1])
  })

  it('is six empty bars without a subtree', () => {
    expect(countDeviceStatuses(undefined).map((i) => i.count)).toEqual([0, 0, 0, 0, 0, 0])
  })
})
