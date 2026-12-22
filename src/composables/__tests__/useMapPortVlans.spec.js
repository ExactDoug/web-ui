import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref, toValue } from 'vue'
import { useMapPortVlans } from '@/composables/useMapPortVlans'

const objects = ref(new Map())
const update = vi.fn()
const remove = vi.fn()
const invalidateQueries = vi.fn()

vi.mock('@tanstack/vue-query', async (original) => ({
  ...(await original()),
  useQueryClient: () => ({ invalidateQueries }),
}))
vi.mock('@/queries/useObjectQueries', async (original) => ({
  ...(await original()),
  useObjectsByIds: (ids) => ({
    objectsById: computed(
      () =>
        new Map(
          toValue(ids)
            .filter((id) => objects.value.has(id))
            .map((id) => [id, objects.value.get(id)]),
        ),
    ),
  }),
  useUpdateObjectCustomAttribute: () => ({ mutateAsync: update, isPending: { value: false } }),
  useDeleteObjectCustomAttribute: () => ({ mutateAsync: remove, isPending: { value: false } }),
}))

const MAP = 700
const FOLDER = 70
const attribute = (name, value, sourceObject = 0, flags = {}) => ({
  name,
  value,
  sourceObject,
  flags: { inheritable: false, redefined: false, conflict: false, ...flags },
})

function setObjects({ attributes = [], mapRights = null, folderRights = null } = {}) {
  objects.value = new Map([
    [
      MAP,
      {
        id: MAP,
        name: 'Site map',
        parents: [FOLDER],
        customAttributes: attributes,
        effectiveRights: mapRights,
      },
    ],
    [FOLDER, { id: FOLDER, name: 'Site', parents: [], effectiveRights: folderRights }],
  ])
}

beforeEach(() => {
  vi.clearAllMocks()
  setObjects()
})

describe('useMapPortVlans', () => {
  it('offers the map and its folder, as far as the user may write to them', () => {
    const { targets } = useMapPortVlans(MAP)
    expect(targets.value).toEqual([
      { id: MAP, name: 'Site map', own: true },
      { id: FOLDER, name: 'Site', own: false },
    ])
    setObjects({ mapRights: { modify: false } })
    expect(targets.value.map((t) => t.id)).toEqual([FOLDER])
    setObjects({ mapRights: { modify: false }, folderRights: { modify: false } })
    expect(targets.value).toEqual([])
    expect(useMapPortVlans(null).targets.value).toEqual([])
  })

  it('starts from where the choice is kept now', () => {
    const { currentTargetId, canReset } = useMapPortVlans(MAP)
    expect([currentTargetId.value, canReset.value]).toEqual([MAP, false])
    setObjects({ attributes: [attribute('map.vlanData', '10', FOLDER)] })
    expect([currentTargetId.value, canReset.value]).toEqual([FOLDER, true])
    // Inherited from further up, where this dialog does not reach.
    setObjects({ attributes: [attribute('map.vlanData', '10', 5)] })
    expect([currentTargetId.value, canReset.value]).toEqual([MAP, false])
  })

  it('saves on the map itself, not for what is below it', async () => {
    await useMapPortVlans(MAP).save({ targetId: MAP, data: [10], voice: null })
    expect(update.mock.calls.map(([call]) => call)).toEqual([
      { id: MAP, name: 'map.vlanData', payload: { value: '10', inheritable: false } },
      { id: MAP, name: 'map.vlanVoice', payload: { value: 'none', inheritable: false } },
    ])
    expect(remove).not.toHaveBeenCalled()
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['network-maps', 'detail'] })
  })

  it('writes several data VLANs as a list, and none as "none"', async () => {
    const { save } = useMapPortVlans(MAP)
    await save({ targetId: MAP, data: [10, 171], voice: 20 })
    await save({ targetId: MAP, data: [], voice: 20 })
    const data = update.mock.calls.filter(([call]) => call.name === 'map.vlanData')
    expect(data.map(([call]) => call.payload.value)).toEqual(['10, 171', 'none'])
  })

  it('keeps an attribute inheritable that was so', async () => {
    setObjects({ attributes: [attribute('map.vlanData', '1', 0, { inheritable: true })] })
    await useMapPortVlans(MAP).save({ targetId: MAP, data: [10], voice: 30 })
    expect(update.mock.calls.map(([call]) => call.payload.inheritable)).toEqual([true, false])
  })

  it('saves on the folder for every map, and takes away what would hide it on this one', async () => {
    setObjects({
      attributes: [
        attribute('map.vlanData', '1', FOLDER, { redefined: true }),
        attribute('map.vlanVoice', '2', FOLDER),
      ],
    })
    await useMapPortVlans(MAP).save({ targetId: FOLDER, data: [10], voice: 30 })
    expect(update.mock.calls.map(([call]) => [call.id, call.payload.inheritable])).toEqual([
      [FOLDER, true],
      [FOLDER, true],
    ])
    expect(remove.mock.calls).toEqual([[{ id: MAP, name: 'map.vlanData' }]])
  })

  it('goes back to detection by removing them where they are kept', async () => {
    setObjects({
      attributes: [
        attribute('map.vlanData', '1'),
        attribute('map.vlanVoice', '2', FOLDER),
        attribute('map.vlanOverlay', '1'),
      ],
    })
    await useMapPortVlans(MAP).reset()
    expect(remove.mock.calls).toEqual([
      [{ id: MAP, name: 'map.vlanData' }],
      [{ id: FOLDER, name: 'map.vlanVoice' }],
    ])
  })

  it('reads the map again even when a save fails halfway, and passes the error on', async () => {
    update.mockResolvedValueOnce().mockRejectedValueOnce(new Error('denied'))
    await expect(
      useMapPortVlans(MAP).save({ targetId: MAP, data: [10], voice: 30 }),
    ).rejects.toThrow('denied')
    expect(invalidateQueries).toHaveBeenCalled()
  })
})
