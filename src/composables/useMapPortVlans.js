import { computed, toValue } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { hasObjectRight } from '@/auth/objectAccessRights'
import { networkMapKeys } from '@/queries/useNetworkMapQueries'
import {
  objectKeys,
  useDeleteObjectCustomAttribute,
  useObjectsByIds,
  useUpdateObjectCustomAttribute,
} from '@/queries/useObjectQueries'
import { DATA_VLAN_ATTRIBUTE, VOICE_VLAN_ATTRIBUTE } from '@/utils/networkMapVlans'

const ATTRIBUTES = [DATA_VLAN_ATTRIBUTE, VOICE_VLAN_ATTRIBUTE]

const isOwn = (attribute) => attribute.sourceObject === 0 || !!attribute.flags?.redefined

/**
 * Where the data and voice VLAN of a map are kept: on the object itself, or on a parent of it for
 * everything below that parent.
 *
 * @param {import('vue').MaybeRefOrGetter<number | null>} objectId - the map, or the node whose
 *   topology is shown; null = not to be changed now
 */
export function useMapPortVlans(objectId) {
  const queryClient = useQueryClient()
  const update = useUpdateObjectCustomAttribute()
  const remove = useDeleteObjectCustomAttribute()

  const id = computed(() => Number(toValue(objectId)) || null)
  const { objectsById: own } = useObjectsByIds(() => (id.value ? [id.value] : []))
  const object = computed(() => own.value.get(id.value) ?? null)
  const { objectsById: parents } = useObjectsByIds(() => object.value?.parents ?? [])

  /** Objects the user may write to, the object itself first. */
  const targets = computed(() => {
    if (!object.value) return []
    const candidates = [
      object.value,
      ...(object.value.parents ?? []).map((parent) => parents.value.get(parent)),
    ]
    return candidates
      .filter((target) => target && hasObjectRight(target, 'MODIFY'))
      .map((target) => ({ id: target.id, name: target.name, own: target.id === id.value }))
  })

  const stored = computed(() =>
    (object.value?.customAttributes ?? []).filter((a) => ATTRIBUTES.includes(a.name)),
  )

  /** Where they are set now, else the object itself. */
  const currentTargetId = computed(() => {
    const source = stored.value.map((a) => (isOwn(a) ? id.value : a.sourceObject))[0]
    const known = targets.value.find((target) => target.id === source) ?? targets.value[0]
    return known?.id ?? null
  })

  const canReset = computed(() =>
    stored.value.some(
      (a) => isOwn(a) || targets.value.some((target) => target.id === a.sourceObject),
    ),
  )

  /** Maps read inherited values too, so a change on a folder reaches every open one. */
  function refresh() {
    queryClient.invalidateQueries({ queryKey: networkMapKeys.details() })
    queryClient.invalidateQueries({ queryKey: objectKeys.detail(id.value) })
  }

  /**
   * @param {{ targetId: number, data: number[], voice: number | null }} choice - null = none
   */
  async function save({ targetId, data, voice }) {
    const onSelf = targetId === id.value
    try {
      for (const [name, vlans] of [
        [DATA_VLAN_ATTRIBUTE, data.join(', ')],
        [VOICE_VLAN_ATTRIBUTE, voice],
      ]) {
        const mine = stored.value.find((a) => a.name === name && isOwn(a))
        await update.mutateAsync({
          id: targetId,
          name,
          payload: {
            value: `${vlans || 'none'}`,
            inheritable: !onSelf || !!mine?.flags?.inheritable,
          },
        })
        // The object's own value would hide the one just set above it.
        if (!onSelf && mine) await remove.mutateAsync({ id: id.value, name })
      }
    } finally {
      refresh()
    }
  }

  /** Back to detection. */
  async function reset() {
    try {
      for (const a of stored.value) {
        const holder = isOwn(a) ? id.value : a.sourceObject
        if (!targets.value.some((target) => target.id === holder)) continue
        await remove.mutateAsync({ id: holder, name: a.name })
      }
    } finally {
      refresh()
    }
  }

  const saving = computed(() => update.isPending.value || remove.isPending.value)

  return { targets, currentTargetId, canReset, saving, save, reset }
}
