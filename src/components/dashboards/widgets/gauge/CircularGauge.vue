<script setup>
import { computed } from 'vue'

/** One legacy CircularGauge element: a ring filled clockwise from the top. */
const props = defineProps({
  /** { name, text, color, segments: [{ from, to, color }] } */
  cell: { type: Object, required: true },
  showName: { type: Boolean, default: true },
  nameInside: { type: Boolean, default: false },
})

const RADIUS = 42
const INSIDE_NAME_CHARS = 18

// Sized in viewBox units, so the text scales with the ring. Legacy draws every value at the size
// that fits 8 digits (about 16 here); only a longer value gets a smaller font.
const valueFontSize = computed(() => Math.min(16, 110 / Math.max(1, props.cell.text.length)))

const insideName = computed(() => {
  const name = props.cell.name ?? ''
  return name.length > INSIDE_NAME_CHARS ? name.slice(0, INSIDE_NAME_CHARS - 1) + '...' : name
})
</script>

<template>
  <div class="circular-gauge">
    <svg
      class="circular-gauge-ring"
      viewBox="0 0 100 100"
      role="img"
      :aria-label="`${cell.name}: ${cell.text}`"
    >
      <circle class="circular-gauge-track" cx="50" cy="50" :r="RADIUS" />
      <circle
        v-for="(seg, i) in cell.segments"
        :key="i"
        class="circular-gauge-fill"
        cx="50"
        cy="50"
        :r="RADIUS"
        pathLength="100"
        :stroke="seg.color"
        :stroke-dasharray="`${(seg.to - seg.from) * 100} 100`"
        :stroke-dashoffset="-seg.from * 100"
        transform="rotate(-90 50 50)"
      />
      <text
        class="circular-gauge-value"
        x="50"
        :y="showName && nameInside ? 47 : 51"
        :font-size="valueFontSize"
        :style="cell.color ? { fill: cell.color } : null"
      >
        {{ cell.text }}
      </text>
      <text v-if="showName && nameInside" class="circular-gauge-inside-name" x="50" y="63">
        {{ insideName }}
      </text>
    </svg>
    <span v-if="showName && !nameInside" class="circular-gauge-name" :title="cell.name">
      {{ cell.name }}
    </span>
  </div>
</template>

<style scoped>
.circular-gauge {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
  min-width: 0;
  min-height: 0;
  padding: 0.5rem;
}

.circular-gauge-ring {
  flex: 1;
  width: 100%;
  min-height: 0;
}

.circular-gauge-track,
.circular-gauge-fill {
  fill: none;
  stroke-width: 12;
}

.circular-gauge-track {
  stroke: color-mix(in srgb, var(--p-text-color) 9%, transparent);
}

.circular-gauge-value {
  fill: var(--p-text-muted-color);
  font-weight: 700;
  text-anchor: middle;
  dominant-baseline: central;
}

.circular-gauge-inside-name {
  fill: var(--p-text-muted-color);
  font-size: 7px;
  text-anchor: middle;
  dominant-baseline: central;
}

.circular-gauge-name {
  max-width: 100%;
  overflow: hidden;
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
