<script setup>
import GaugeRuler from './GaugeRuler.vue'

/**
 * Legacy BarGauge elements. Vertical orientation stacks full-width bars under one shared scale;
 * otherwise upright bars stand side by side beside it. Every bar of a widget has the same range.
 */
const props = defineProps({
  /** [{ name, text, color, segments: [{ from, to, color }] }] */
  cells: { type: Array, required: true },
  range: { type: Object, required: true },
  vertical: { type: Boolean, default: false },
  showName: { type: Boolean, default: true },
})

const percent = (fraction) => `${fraction * 100}%`

function segmentStyle(seg) {
  const size = percent(seg.to - seg.from)
  return props.vertical
    ? { left: percent(seg.from), width: size, background: seg.color }
    : { bottom: percent(seg.from), height: size, background: seg.color }
}

const valueStyle = (cell) => (cell.color ? { color: cell.color } : null)
</script>

<template>
  <div v-if="vertical" class="bar-stack">
    <div v-for="(cell, i) in cells" :key="i" class="bar-stack-row">
      <div class="bar-stack-head">
        <span v-if="showName" class="bar-gauge-name" :title="cell.name">{{ cell.name }}</span>
        <span class="bar-gauge-value" :style="valueStyle(cell)">{{ cell.text }}</span>
      </div>
      <div class="bar-gauge-track bar-gauge-track--flat">
        <span
          v-for="(seg, j) in cell.segments"
          :key="j"
          class="bar-gauge-fill"
          :class="{ 'bar-gauge-fill--end': j === cell.segments.length - 1 }"
          :style="segmentStyle(seg)"
        />
      </div>
    </div>
    <GaugeRuler :min="range.min" :max="range.max" />
  </div>

  <div
    v-else
    class="bar-columns"
    :style="{ gridTemplateColumns: `auto repeat(${cells.length}, minmax(0, 1fr))` }"
  >
    <GaugeRuler class="bar-columns-ruler" vertical :min="range.min" :max="range.max" />
    <template v-for="(cell, i) in cells" :key="i">
      <span class="bar-gauge-value" :style="{ gridColumn: i + 2, ...valueStyle(cell) }">
        {{ cell.text }}
      </span>
      <div
        class="bar-gauge-track bar-gauge-track--upright"
        :style="{ gridColumn: i + 2 }"
        role="img"
        :aria-label="`${cell.name}: ${cell.text}`"
      >
        <span
          v-for="(seg, j) in cell.segments"
          :key="j"
          class="bar-gauge-fill"
          :class="{ 'bar-gauge-fill--end': j === cell.segments.length - 1 }"
          :style="segmentStyle(seg)"
        />
      </div>
      <span
        v-if="showName"
        class="bar-gauge-name bar-columns-name"
        :style="{ gridColumn: i + 2 }"
        :title="cell.name"
      >
        {{ cell.name }}
      </span>
    </template>
  </div>
</template>

<style scoped>
.bar-gauge-name {
  min-width: 0;
  overflow: hidden;
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bar-gauge-value {
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--p-text-muted-color);
  white-space: nowrap;
}

.bar-gauge-track {
  position: relative;
  overflow: hidden;
  border-radius: 999px;
  background: color-mix(in srgb, var(--p-text-color) 9%, transparent);
}

.bar-gauge-fill {
  position: absolute;
  transition:
    width 0.3s ease,
    height 0.3s ease;
}

/* Stacked: name and value above each full-width bar, one scale under all of them. */
.bar-stack {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.625rem;
  min-width: 0;
  min-height: 0;
  padding: 0.5rem 0.75rem;
}

.bar-stack-row {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.bar-stack-head {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
}

.bar-stack-head .bar-gauge-value {
  margin-left: auto;
}

.bar-gauge-track--flat {
  height: 10px;
}

.bar-gauge-track--flat .bar-gauge-fill {
  top: 0;
  bottom: 0;
}

.bar-gauge-track--flat .bar-gauge-fill--end {
  border-radius: 0 999px 999px 0;
}

/* Side by side: value over each upright bar, name under it, the scale on the left. */
.bar-columns {
  flex: 1;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  column-gap: 0.75rem;
  row-gap: 0.25rem;
  justify-items: center;
  min-width: 0;
  min-height: 0;
  padding: 0.5rem 0.75rem;
}

.bar-columns-ruler {
  grid-row: 2;
  grid-column: 1;
  justify-self: end;
}

.bar-columns .bar-gauge-value {
  grid-row: 1;
}

.bar-gauge-track--upright {
  grid-row: 2;
  width: 14px;
  height: 100%;
}

.bar-gauge-track--upright .bar-gauge-fill {
  left: 0;
  right: 0;
}

.bar-gauge-track--upright .bar-gauge-fill--end {
  border-radius: 999px 999px 0 0;
}

.bar-columns-name {
  grid-row: 3;
  max-width: 100%;
}
</style>
