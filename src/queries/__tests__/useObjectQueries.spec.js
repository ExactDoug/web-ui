import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, ref, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'

vi.mock('@/api/objectsApi', () => ({
  getChassisLayout: vi.fn(),
  getObject: vi.fn(),
  getDciHistory: vi.fn(),
  getDciValues: vi.fn(),
  queryMetric: vi.fn(),
  updateObjectProperties: vi.fn(),
}))

const objectsApi = await import('@/api/objectsApi')
const {
  useChassisLayout,
  useObjectsByIds,
  useDciHistory,
  usePrefetchDciHistory,
  useDciValues,
  useUpdateObjectProperties,
  useIcmpStatistics,
  objectKeys,
} = await import('../useObjectQueries')
const { alarmKeys } = await import('../useAlarmQueries')
const { dashboardKeys } = await import('../useDashboardQueries')
const { networkMapKeys } = await import('../useNetworkMapQueries')

/** One element 10 HP wide, 1 RU high, at HP/RU origin offsets - as the server sends it. */
function rawChassisLayout() {
  return {
    chassisId: 500,
    name: 'Chassis',
    controllerId: 0,
    status: 0,
    objects: [
      {
        id: 501,
        name: 'card',
        objectClass: 2,
        status: 0,
        placement: {
          positionWidth: 2,
          positionWidthUnits: 0,
          positionHeight: 1,
          positionHeightUnits: 0,
          width: 10,
          widthUnits: 0,
          height: 1,
          heightUnits: 0,
          orientation: 1,
        },
      },
    ],
  }
}

let queryClient

function withComposable(composable) {
  let api
  const wrapper = mount(
    defineComponent({
      setup() {
        api = composable()
        return () => h('div')
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient }]] } },
  )
  return { api, wrapper }
}

async function settle(turns = 12) {
  for (let i = 0; i < turns; i++) {
    await new Promise((resolve) => setTimeout(resolve, 1))
    await nextTick()
  }
}

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  })
  vi.clearAllMocks()
})

afterEach(() => {
  queryClient.clear()
})

// The unit system is part of the cached value: a chassis opened before its detail resolves
// reads the 'hp-ru' default, and the cache must not keep serving HP/RU numbers once it is mm.
describe('useChassisLayout unit system', () => {
  it('re-adapts to mm when the chassis unit system resolves after first render', async () => {
    objectsApi.getChassisLayout.mockResolvedValue(rawChassisLayout())

    const unitSystem = ref('hp-ru')
    const { api } = withComposable(() => useChassisLayout(500, unitSystem))
    await settle()

    expect(api.data.value.elements[0]).toMatchObject({ x: 2, y: 1, width: 10, height: 1 })

    unitSystem.value = 'mm'
    await settle()

    const element = api.data.value.elements[0]
    expect(element.x).toBeCloseTo(2 * 5.08, 5)
    expect(element.y).toBeCloseTo(44.45, 5)
    expect(element.width).toBeCloseTo(10 * 5.08, 5)
    expect(element.height).toBeCloseTo(44.45, 5)
  })

  it('keys mm and hp-ru layouts separately, and the id-only key matches both', () => {
    expect(objectKeys.chassisLayout(500, 'mm')).not.toEqual(objectKeys.chassisLayout(500, 'hp-ru'))
    const prefix = objectKeys.chassisLayout(500)
    expect(objectKeys.chassisLayout(500, 'mm').slice(0, prefix.length)).toEqual(prefix)
  })
})

describe('useUpdateObjectProperties', () => {
  function invalidated(spy, key) {
    return spy.mock.calls.some(
      ([filters]) => JSON.stringify(filters?.queryKey) === JSON.stringify(key),
    )
  }

  function sourceSnapshotInvalidated(spy) {
    return invalidated(spy, alarmKeys.sourceObjects())
  }

  it('re-reads the Dashboards and Network Maps trees after a change they show', async () => {
    objectsApi.updateObjectProperties.mockResolvedValue({})
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    const { api } = withComposable(() => useUpdateObjectProperties())

    await api.mutateAsync({ id: 7001, payload: { category: 4 } })

    expect(invalidated(spy, dashboardKeys.tree())).toBe(true)
    expect(invalidated(spy, networkMapKeys.tree())).toBe(true)
  })

  it('leaves the Dashboards and Network Maps trees alone for a comments-only save', async () => {
    objectsApi.updateObjectProperties.mockResolvedValue({})
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    const { api } = withComposable(() => useUpdateObjectProperties())

    await api.mutateAsync({ id: 7001, payload: { comments: 'x' } })

    expect(invalidated(spy, dashboardKeys.tree())).toBe(false)
    expect(invalidated(spy, networkMapKeys.tree())).toBe(false)
  })

  it('re-reads the alarm source snapshot when the category may have changed', async () => {
    objectsApi.updateObjectProperties.mockResolvedValue({})
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    const { api } = withComposable(() => useUpdateObjectProperties())

    await api.mutateAsync({ id: 100, payload: { name: 'core-router', category: 4 } })

    expect(sourceSnapshotInvalidated(spy)).toBe(true)
  })

  it('leaves the snapshot alone for a save without a category', async () => {
    objectsApi.updateObjectProperties.mockResolvedValue({})
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    const { api } = withComposable(() => useUpdateObjectProperties())

    await api.mutateAsync({ id: 100, payload: { width: 600 } })

    expect(sourceSnapshotInvalidated(spy)).toBe(false)
  })
})

// Partial documents (objects the user cannot fully read) must never land in objectKeys.detail.
describe('useObjectsByIds with a delegate', () => {
  it('asks through the delegate and keeps partial documents out of the detail cache', async () => {
    objectsApi.getObject.mockImplementation((id) =>
      Promise.resolve(
        id === 2
          ? { id, class: 'Node', name: 'n2', partial: true }
          : { id, class: 'Node', name: `n${id}` },
      ),
    )

    const { api } = withComposable(() => useObjectsByIds([1, 2], { delegate: 700 }))
    await settle()

    expect(objectsApi.getObject).toHaveBeenCalledWith(1, expect.objectContaining({ delegate: 700 }))
    expect(api.objectsById.value.get(2).name).toBe('n2')
    expect(queryClient.getQueryData(objectKeys.delegated(700, 2))).toMatchObject({
      partial: true,
    })
    expect(queryClient.getQueryData(objectKeys.detail(2))).toBeUndefined()
    // A full document is shared with every other view.
    expect(queryClient.getQueryData(objectKeys.detail(1))).toMatchObject({ name: 'n1' })
  })

  it('starts from an object already in the detail cache', async () => {
    queryClient.setQueryData(objectKeys.detail(1), { id: 1, class: 'Node', name: 'cached' })
    objectsApi.getObject.mockResolvedValue({ id: 1, class: 'Node', name: 'fetched' })

    const { api } = withComposable(() => useObjectsByIds([1], { delegate: 700 }))
    await settle()

    expect(objectsApi.getObject).not.toHaveBeenCalled()
    expect(api.objectsById.value.get(1).name).toBe('cached')
  })

  it('reads the detail cache directly without a delegate', async () => {
    objectsApi.getObject.mockResolvedValue({ id: 3, class: 'Node', name: 'n3' })

    withComposable(() => useObjectsByIds([3]))
    await settle()

    expect(objectsApi.getObject).toHaveBeenCalledWith(
      3,
      expect.not.objectContaining({ delegate: expect.anything() }),
    )
    expect(queryClient.getQueryData(objectKeys.detail(3))).toMatchObject({ name: 'n3' })
  })
})

describe('useDciValues', () => {
  /** Answer as objectsApi.getDciValues does: rows keyed by `objectId:dciId`. */
  const answer = (items) =>
    Promise.resolve(
      Object.fromEntries(
        items.map((i) => [`${i.objectId}:${i.dciId}`, { id: i.dciId, type: i.dciId > 8 ? 2 : 1 }]),
      ),
    )

  it('asks once for each distinct DCI and adapts the rows', async () => {
    objectsApi.getDciValues.mockImplementation(answer)
    const a = { objectId: 1, dciId: 2 }
    const table = { objectId: 1, dciId: 9 }

    const { api } = withComposable(() => useDciValues([a, null, table, { ...a }], { delegate: 7 }))
    await settle()

    expect(objectsApi.getDciValues).toHaveBeenCalledTimes(1)
    const [items, options] = objectsApi.getDciValues.mock.calls[0]
    expect(items).toEqual([a, table])
    expect(options.delegate).toBe(7)
    expect(api.valueOf(a).isTable).toBe(false)
    expect(api.valueOf(table).isTable).toBe(true)
    expect(api.valueOf({ objectId: 1, dciId: 3 })).toBeNull()
    expect(api.valueOf(null)).toBeNull()
  })

  it('shares the cache between lists naming the same DCIs in another order', async () => {
    objectsApi.getDciValues.mockImplementation(answer)
    const a = { objectId: 1, dciId: 2 }
    const b = { objectId: 3, dciId: 4 }

    withComposable(() => useDciValues([a, b]))
    await settle()
    const { api } = withComposable(() => useDciValues([b, a]))
    await settle()

    expect(objectsApi.getDciValues).toHaveBeenCalledTimes(1)
    expect(api.valueOf(b).id).toBe(4)
  })

  it('asks nothing for an empty list', async () => {
    withComposable(() => useDciValues([null]))
    await settle()

    expect(objectsApi.getDciValues).not.toHaveBeenCalled()
  })
})

describe('useDciHistory window', () => {
  it('reads the whole window, ending at endAt when one is given', async () => {
    objectsApi.getDciHistory.mockResolvedValue({ values: [] })

    withComposable(() => useDciHistory(7, 9, { endAt: 1_000_000, timeRangeSeconds: 30 * 86400 }))
    await settle()

    expect(objectsApi.getDciHistory).toHaveBeenCalledWith(7, 9, {
      timeFrom: 1_000_000 - 30 * 86400,
      timeTo: 1_000_000,
      maxRows: 10000,
      maxDataPoints: 1000,
      tier: 'auto',
    })
  })

  it('spans the axis over the window that ends at endAt', () => {
    objectsApi.getDciHistory.mockResolvedValue({ values: [] })
    const { api } = withComposable(() =>
      useDciHistory(7, 9, { endAt: 1_000_000, timeRangeSeconds: 3600 }),
    )

    expect(api.timeWindow.value).toEqual({ from: 1_000_000_000 - 3_600_000, to: 1_000_000_000 })
  })

  it('ends a window ending now when its data arrived', async () => {
    objectsApi.getDciHistory.mockResolvedValue({ values: [] })

    const { api } = withComposable(() => useDciHistory(7, 9))
    await settle()

    const { from, to } = api.timeWindow.value
    expect(to).toBe(api.dataUpdatedAt.value)
    expect(to - from).toBe(24 * 3_600_000)
  })

  it('caches an anchored window apart from the window ending now', async () => {
    objectsApi.getDciHistory.mockResolvedValue({ values: [] })

    withComposable(() => useDciHistory(7, 9))
    withComposable(() => useDciHistory(7, 9, { endAt: 1_000_000 }))
    await settle()

    expect(objectsApi.getDciHistory).toHaveBeenCalledTimes(2)
  })

  it('reads each cell of a table DCI apart, by column and instance', async () => {
    objectsApi.getDciHistory.mockResolvedValue({ values: [] })

    withComposable(() => useDciHistory(7, 9, { column: 'IN', instance: 'eth0' }))
    withComposable(() => useDciHistory(7, 9, { column: 'IN', instance: 'eth1' }))
    withComposable(() => useDciHistory(7, 9))
    await settle()

    const cells = objectsApi.getDciHistory.mock.calls.map(([, , p]) => [p.column, p.instance])
    expect(cells).toEqual([
      ['IN', 'eth0'],
      ['IN', 'eth1'],
      [undefined, undefined],
    ])
  })

  it('serves a prefetched window without fetching it again', async () => {
    objectsApi.getDciHistory.mockResolvedValue({ values: [{ timestamp: 1, value: '5' }] })

    const { api: prefetch } = withComposable(() => usePrefetchDciHistory())
    await prefetch(7, 9, { endAt: 1_000_000 })
    const { api } = withComposable(() => useDciHistory(7, 9, { endAt: 1_000_000 }))
    await settle()

    expect(objectsApi.getDciHistory).toHaveBeenCalledTimes(1)
    expect(api.data.value.values[0].value).toBe('5')
  })
})

describe('useIcmpStatistics', () => {
  const node = (extra = {}) => ({
    id: 5,
    class: 'Node',
    ipAddress: { address: '10.0.0.5' },
    icmp: { statCollectionMode: 'default' },
    // What an older server's document leaves out.
    icmpStatistics: undefined,
    ...extra,
  })

  it('reads average and loss as internal metrics', async () => {
    objectsApi.queryMetric.mockImplementation((id, origin, name) =>
      Promise.resolve({ value: name === 'ICMP.PacketLoss' ? '4' : '12' }),
    )
    const { api } = withComposable(() => useIcmpStatistics(node()))
    await settle()

    expect(objectsApi.queryMetric.mock.calls.map((c) => c.slice(0, 3))).toEqual([
      [5, 'internal', 'ICMP.ResponseTime.Average'],
      [5, 'internal', 'ICMP.PacketLoss'],
    ])
    expect(api.statistics.value).toEqual({ average: 12, packetLoss: 4 })
  })

  it('is null when the server does not collect them', async () => {
    objectsApi.queryMetric.mockRejectedValue(Object.assign(new Error('nope'), { status: 404 }))
    const { api } = withComposable(() => useIcmpStatistics(node()))
    await settle()
    expect(api.statistics.value).toBeNull()
  })

  it('asks nothing when the document carries them, or they cannot exist', async () => {
    const stats = { last: 1, min: 1, max: 3, average: 2, packetLoss: 0 }
    const { api } = withComposable(() => useIcmpStatistics(node({ icmpStatistics: stats })))
    withComposable(() => useIcmpStatistics(node({ icmp: { statCollectionMode: 'off' } })))
    withComposable(() => useIcmpStatistics(node({ ipAddress: { address: '0.0.0.0' } })))
    withComposable(() => useIcmpStatistics({ id: 6, class: 'Interface' }))
    await settle()

    expect(objectsApi.queryMetric).not.toHaveBeenCalled()
    expect(api.statistics.value).toBe(stats)
  })

  it('asks nothing when the document says none are collected yet', async () => {
    const { api } = withComposable(() => useIcmpStatistics(node({ icmpStatistics: null })))
    await settle()
    expect(objectsApi.queryMetric).not.toHaveBeenCalled()
    expect(api.statistics.value).toBeNull()
  })
})
