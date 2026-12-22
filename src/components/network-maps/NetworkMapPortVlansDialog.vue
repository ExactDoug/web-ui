<script setup>
// Confirms or corrects the data and the voice VLAN found on the ordinary ports of a map.
import { computed, ref, watch } from 'vue'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import MultiSelect from 'primevue/multiselect'
import Select from 'primevue/select'
import FormField from '@/components/common/FormField.vue'

const props = defineProps({
  visible: { type: Boolean, required: true },
  /** @type {import('vue').PropType<object>} from buildVlanOverlay() */
  overlay: { type: Object, required: true },
  /** @type {import('vue').PropType<{ id: number, name: string, own: boolean }[]>} */
  targets: { type: Array, required: true },
  currentTargetId: { type: Number, default: null },
  /** There is a saved choice to go back from. */
  canReset: { type: Boolean, default: false },
  saving: { type: Boolean, default: false },
})

const emit = defineEmits(['update:visible', 'save', 'reset'])

/** Select shows no label for a null option value. */
const NONE = 0

const data = ref(NONE)
/** Beyond the first. Seldom right, so the field for them opens on request. */
const moreData = ref([])
const moreShown = ref(false)
const voice = ref(NONE)
const targetId = ref(null)

watch(
  () => props.visible,
  (open) => {
    if (!open) return
    const [first, ...more] = props.overlay.portVlans.data
    data.value = first ?? NONE
    moreData.value = more
    moreShown.value = more.length > 0
    voice.value = props.overlay.portVlans.voice ?? NONE
    targetId.value = props.currentTargetId
  },
  { immediate: true },
)

const vlanLabel = ({ id, name }) => (name ? `${id} ${name}` : `${id}`)

/** A VLAN that was chosen earlier and is on no link now stays in the list. */
const vlanOptions = computed(() => {
  const known = new Map(props.overlay.vlans.map((vlan) => [vlan.id, vlanLabel(vlan)]))
  for (const id of [...props.overlay.portVlans.data, props.overlay.portVlans.voice]) {
    if (id !== null && !known.has(id)) known.set(id, `${id} (not on this map)`)
  }
  return [{ value: NONE, label: 'None' }, ...[...known].map(([value, label]) => ({ value, label }))]
})

const moreOptions = computed(() =>
  vlanOptions.value.filter(({ value }) => value !== NONE && value !== data.value),
)

const dataVlans = computed(() => [...new Set([data.value, ...moreData.value])].filter(Boolean))

const targetOptions = computed(() =>
  props.targets.map((target) => ({
    value: target.id,
    label: target.own ? `Only ${target.name}` : `Everything in ${target.name}`,
  })),
)

const VOICE_BY = {
  name: 'Voice was recognized by its name.',
  ports: 'Data is the one more ports carry alone.',
  guess: 'Which of the two is voice is a guess.',
}

const detection = computed(() => {
  const found = props.overlay.portVlans.detected
  const roles = [
    found.data !== null && `data ${found.data}`,
    found.voice !== null && `voice ${found.voice}`,
  ].filter(Boolean)
  if (!roles.length) return 'No usual VLANs were found on the ports with an end device.'
  const share = `${found.ports} of ${found.ofPorts} ports with an end device carry nothing else.`
  const how = found.data !== null ? VOICE_BY[found.voiceBy] : null
  return [`Detected: ${roles.join(', ')}.`, share, how].filter(Boolean).join(' ')
})

const sameTwice = computed(() => dataVlans.value.includes(voice.value))

function onSave() {
  emit('save', {
    targetId: targetId.value,
    data: dataVlans.value,
    voice: voice.value || null,
  })
}
</script>

<template>
  <Dialog
    :visible="visible"
    header="Data and Voice VLAN"
    modal
    :style="{ width: '440px' }"
    @update:visible="emit('update:visible', $event)"
  >
    <div class="port-vlans">
      <p class="port-vlans__intro">
        Ports with only these VLANs are the ordinary ones. The map can draw them thin, so that the
        other links stand out.
      </p>
      <FormField v-slot="{ id }" label="Data VLAN">
        <Select
          v-model="data"
          :input-id="id"
          :options="vlanOptions"
          option-label="label"
          option-value="value"
          filter
          class="port-vlans__control"
        />
      </FormField>
      <Button
        v-if="!moreShown"
        label="Add another data VLAN"
        size="small"
        text
        class="port-vlans__more"
        :disabled="data === NONE"
        @click="moreShown = true"
      />
      <FormField
        v-else
        v-slot="{ id }"
        label="More Data VLANs"
        hint="Not recommended: ports with these are drawn thin too, so they are easy to overlook."
      >
        <MultiSelect
          v-model="moreData"
          :input-id="id"
          :options="moreOptions"
          option-label="label"
          option-value="value"
          filter
          :show-toggle-all="false"
          placeholder="None"
          class="port-vlans__control"
        />
      </FormField>
      <FormField
        v-slot="{ id }"
        label="Voice VLAN"
        :error="sameTwice ? 'Choose a different VLAN, or None.' : ''"
      >
        <Select
          v-model="voice"
          :input-id="id"
          :options="vlanOptions"
          option-label="label"
          option-value="value"
          filter
          class="port-vlans__control"
        />
      </FormField>
      <p class="port-vlans__detection">{{ detection }}</p>
      <FormField
        v-slot="{ id }"
        label="Applies to"
        hint="A map or node with a choice of its own keeps it."
      >
        <Select
          v-model="targetId"
          :input-id="id"
          :options="targetOptions"
          option-label="label"
          option-value="value"
          class="port-vlans__control"
        />
      </FormField>
    </div>

    <template #footer>
      <Button
        v-if="canReset"
        label="Use detection"
        text
        severity="secondary"
        class="port-vlans__reset"
        :disabled="saving"
        @click="emit('reset')"
      />
      <Button label="Cancel" text severity="secondary" @click="emit('update:visible', false)" />
      <Button
        label="Save"
        icon="pi pi-check"
        :loading="saving"
        :disabled="sameTwice || targetId === null"
        @click="onSave"
      />
    </template>
  </Dialog>
</template>

<style scoped>
.port-vlans {
  display: flex;
  flex-direction: column;
  gap: 0.875rem;
}

.port-vlans__intro,
.port-vlans__detection {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.45;
  color: var(--p-text-muted-color);
}

.port-vlans__control {
  width: 100%;
}

.port-vlans__more {
  align-self: flex-start;
  margin-block: -0.5rem;
  margin-inline-start: -0.5rem;
}

.port-vlans__reset {
  margin-inline-end: auto;
}
</style>
