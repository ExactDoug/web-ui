<script setup>
import { computed, ref } from 'vue'
import { useElementSize } from '@/composables/useElementSize'
import { rulerTicks } from '@/utils/gaugeDisplay'

/** Scale for bar gauges that share one range. */
const props = defineProps({
  min: { type: Number, required: true },
  max: { type: Number, required: true },
  /** Runs bottom to top beside upright bars instead of left to right under flat ones. */
  vertical: { type: Boolean, default: false },
})

// Space each label needs along the ruler, px.
const HORIZONTAL_SPACING = 56
const VERTICAL_SPACING = 28
const UNMEASURED_STEPS = 5

const root = ref(null)
const { width, height } = useElementSize(root)

const ticks = computed(() => {
  const size = props.vertical ? height.value : width.value
  const spacing = props.vertical ? VERTICAL_SPACING : HORIZONTAL_SPACING
  const count = size ? Math.max(1, Math.floor(size / spacing)) : UNMEASURED_STEPS
  return rulerTicks(props.min, props.max, count)
})

const labelChars = computed(() => Math.max(1, ...ticks.value.map((t) => t.label.length)))

// End labels stay inside the ruler instead of centering on their mark.
const edgeOf = (tick) => (tick.fraction <= 0 ? 'start' : tick.fraction >= 1 ? 'end' : 'mid')

const positionOf = (tick) =>
  props.vertical ? { bottom: `${tick.fraction * 100}%` } : { left: `${tick.fraction * 100}%` }
</script>

<template>
  <div
    ref="root"
    class="gauge-ruler"
    :class="vertical ? 'gauge-ruler--vertical' : 'gauge-ruler--horizontal'"
    :style="vertical ? { '--ruler-chars': labelChars } : null"
    aria-hidden="true"
  >
    <span
      v-for="tick in ticks"
      :key="tick.value"
      class="gauge-ruler-tick"
      :class="`gauge-ruler-tick--${edgeOf(tick)}`"
      :style="positionOf(tick)"
    >
      <span class="gauge-ruler-label">{{ tick.label }}</span>
    </span>
  </div>
</template>

<style scoped>
.gauge-ruler {
  position: relative;
  font-size: 0.6875rem;
  line-height: 1;
  color: var(--p-text-muted-color);
}

.gauge-ruler-tick {
  position: absolute;
}

.gauge-ruler-tick::before {
  content: '';
  position: absolute;
  background: currentColor;
  opacity: 0.5;
}

.gauge-ruler-label {
  position: absolute;
  white-space: nowrap;
}

.gauge-ruler--horizontal {
  height: 1rem;
}

.gauge-ruler--horizontal .gauge-ruler-tick {
  top: 0;
  bottom: 0;
}

.gauge-ruler--horizontal .gauge-ruler-tick::before {
  top: 0;
  left: -0.5px;
  width: 1px;
  height: 4px;
}

.gauge-ruler--horizontal .gauge-ruler-label {
  top: 6px;
  transform: translateX(-50%);
}

.gauge-ruler--horizontal .gauge-ruler-tick--start .gauge-ruler-label {
  transform: none;
}

.gauge-ruler--horizontal .gauge-ruler-tick--end .gauge-ruler-label {
  transform: translateX(-100%);
}

.gauge-ruler--vertical {
  width: calc(var(--ruler-chars) * 1ch + 8px);
  height: 100%;
}

.gauge-ruler--vertical .gauge-ruler-tick {
  left: 0;
  right: 0;
}

.gauge-ruler--vertical .gauge-ruler-tick::before {
  right: 0;
  top: -0.5px;
  width: 4px;
  height: 1px;
}

.gauge-ruler--vertical .gauge-ruler-label {
  right: 7px;
  transform: translateY(-50%);
}

.gauge-ruler--vertical .gauge-ruler-tick--start .gauge-ruler-label {
  transform: translateY(-100%);
}

.gauge-ruler--vertical .gauge-ruler-tick--end .gauge-ruler-label {
  transform: none;
}
</style>
