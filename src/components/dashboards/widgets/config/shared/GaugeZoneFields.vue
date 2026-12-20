<script setup>
import { computed } from 'vue'
import Checkbox from 'primevue/checkbox'
import InputNumber from 'primevue/inputnumber'
import Select from 'primevue/select'
import ColorPickerField from '@/components/common/ColorPickerField.vue'
import FormField from '@/components/common/FormField.vue'
import { GAUGE_COLOR_MODE, GAUGE_TYPE } from '@/utils/gaugeDisplay'
import { useWidgetEditor } from '../editorContext'

/** GaugeConfig fields shared by the DCI gauge and the scripted gauge editors. */
const { form } = useWidgetEditor()

const GAUGE_TYPE_OPTIONS = [
  { label: 'Dial', value: GAUGE_TYPE.DIAL },
  { label: 'Bar', value: GAUGE_TYPE.BAR },
  { label: 'Text', value: GAUGE_TYPE.TEXT },
  { label: 'Circular', value: GAUGE_TYPE.CIRCULAR },
]

const COLOR_MODE_OPTIONS = [
  { label: 'Zone color', value: GAUGE_COLOR_MODE.ZONE },
  { label: 'Fixed custom color', value: GAUGE_COLOR_MODE.CUSTOM },
  { label: 'Active threshold color', value: GAUGE_COLOR_MODE.THRESHOLD },
  { label: 'Data source color', value: GAUGE_COLOR_MODE.DATA_SOURCE },
]

// The dial always draws its name inside, so the choice only changes the circular gauge.
const isCircular = computed(() => form.gaugeType === GAUGE_TYPE.CIRCULAR)
</script>

<template>
  <div class="wpd-field">
    <label class="wpd-label" for="wpd-gaugetype">Gauge type</label>
    <Select
      id="wpd-gaugetype"
      v-model="form.gaugeType"
      :options="GAUGE_TYPE_OPTIONS"
      option-label="label"
      option-value="value"
      size="small"
      class="wpd-input"
    />
  </div>

  <div class="wpd-field">
    <label class="wpd-label" for="wpd-minval">Minimum value</label>
    <InputNumber
      input-id="wpd-minval"
      v-model="form.minValue"
      :max-fraction-digits="4"
      size="small"
      class="wpd-input"
    />
  </div>

  <div class="wpd-field">
    <label class="wpd-label" for="wpd-maxval">Maximum value</label>
    <InputNumber
      input-id="wpd-maxval"
      v-model="form.maxValue"
      :max-fraction-digits="4"
      size="small"
      class="wpd-input"
    />
  </div>

  <div class="wpd-field">
    <label class="wpd-label" for="wpd-lred">Left red zone ends at</label>
    <InputNumber
      input-id="wpd-lred"
      v-model="form.leftRedZone"
      :max-fraction-digits="4"
      size="small"
      class="wpd-input"
    />
  </div>

  <div class="wpd-field">
    <label class="wpd-label" for="wpd-lyellow">Left yellow zone ends at</label>
    <InputNumber
      input-id="wpd-lyellow"
      v-model="form.leftYellowZone"
      :max-fraction-digits="4"
      size="small"
      class="wpd-input"
    />
  </div>

  <div class="wpd-field">
    <label class="wpd-label" for="wpd-ryellow">Right yellow zone starts at</label>
    <InputNumber
      input-id="wpd-ryellow"
      v-model="form.rightYellowZone"
      :max-fraction-digits="4"
      size="small"
      class="wpd-input"
    />
  </div>

  <div class="wpd-field">
    <label class="wpd-label" for="wpd-rred">Right red zone starts at</label>
    <InputNumber
      input-id="wpd-rred"
      v-model="form.rightRedZone"
      :max-fraction-digits="4"
      size="small"
      class="wpd-input"
    />
  </div>

  <div class="wpd-field">
    <label class="wpd-label" for="wpd-colormode">Color mode</label>
    <Select
      id="wpd-colormode"
      v-model="form.colorMode"
      :options="COLOR_MODE_OPTIONS"
      option-label="label"
      option-value="value"
      size="small"
      class="wpd-input"
    />
  </div>

  <FormField
    v-if="form.colorMode === GAUGE_COLOR_MODE.CUSTOM"
    class="wpd-field"
    label="Custom color"
    group
  >
    <ColorPickerField v-model="form.customColor" />
  </FormField>

  <label class="wpd-check-row" for="wpd-gauge-legend">
    <span @click.stop>
      <Checkbox input-id="wpd-gauge-legend" v-model="form.showLegend" :binary="true" />
    </span>
    Show legend
  </label>

  <label
    v-if="isCircular && form.showLegend !== false"
    class="wpd-check-row"
    for="wpd-gauge-inside"
  >
    <span @click.stop>
      <Checkbox input-id="wpd-gauge-inside" v-model="form.legendInside" :binary="true" />
    </span>
    Place legend inside dial
  </label>

  <label class="wpd-check-row" for="wpd-gauge-vertical">
    <span @click.stop>
      <Checkbox input-id="wpd-gauge-vertical" v-model="form.vertical" :binary="true" />
    </span>
    Vertical orientation
  </label>
</template>
