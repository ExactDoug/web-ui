import { computed, ref, toValue } from 'vue'
import { buildVlanOverlay, linkVlanDetails, mapHasVlans } from '@/utils/networkMapVlans'

/**
 * State of the VLAN overlay of one open map, for the canvas and its legend.
 *
 * @param {import('vue').MaybeRefOrGetter<object | null | undefined>} mapData - internal map, all
 *   layers
 * @param {import('vue').MaybeRefOrGetter<boolean | null | undefined>} choice - the user's switch;
 *   null = as the map is set
 * @param {import('vue').MaybeRefOrGetter<boolean | null | undefined>} [endMarksChoice] - the same
 *   for the marks of VLANs at one end only
 */
export function useMapVlanOverlay(mapData, choice, endMarksChoice = null) {
  const available = computed(() => mapHasVlans(toValue(mapData)))
  const built = computed(() => (available.value ? buildVlanOverlay(toValue(mapData)) : null))
  const shown = computed(() => !!built.value && (toValue(choice) ?? built.value.settings.enabled))
  /** Null while it is off. */
  const overlay = computed(() => (shown.value ? built.value : null))
  const endMarks = computed(() => toValue(endMarksChoice) ?? built.value?.settings.endMarks ?? true)

  const chosenVlan = ref(null)
  /** Null once the VLAN is on no link of the map. */
  const focusedVlan = computed({
    get: () => (overlay.value?.colors.has(chosenVlan.value) ? chosenVlan.value : null),
    set: (id) => (chosenVlan.value = id),
  })

  const hoveredLinkId = ref(null)
  const selectedLinkId = ref(null)
  /** Ends of the link under the pointer, else of the selected one. */
  const linkDetails = computed(() =>
    overlay.value
      ? linkVlanDetails(toValue(mapData), hoveredLinkId.value ?? selectedLinkId.value)
      : null,
  )

  function selectLinks(edges) {
    selectedLinkId.value = edges.length === 1 ? edges[0].id : null
  }

  return {
    available,
    shown,
    overlay,
    endMarks,
    focusedVlan,
    hoveredLinkId,
    linkDetails,
    selectLinks,
  }
}
