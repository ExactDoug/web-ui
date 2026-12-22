<script setup>
/**
 * Links of the VLAN overlay, painted over the graph's own (then transparent) lines and under the
 * nodes. The graph keeps the hit testing.
 */
import { computed } from 'vue'

const props = defineProps({
  /** @type {import('vue').PropType<object[]>} from vlanLineFigure() */
  figures: { type: Array, required: true },
  /** Only this VLAN keeps its color; null = all of them. */
  focusedVlan: { type: Number, default: null },
  /** @type {import('vue').PropType<(edgeId: string) => boolean>} */
  isDimmed: { type: Function, required: true },
  dimmedOpacity: { type: Number, required: true },
})

const isFaded = (id) => props.focusedVlan !== null && props.focusedVlan !== id

/** Links can share a stretch: the widest goes on top there, and a dimmed one never does. */
const drawn = computed(() =>
  props.figures
    .map((figure) => ({
      ...figure,
      opacity: props.isDimmed(figure.id) ? props.dimmedOpacity : undefined,
      stops: figure.stops.filter((stop) => !isFaded(stop.id)),
    }))
    .sort((a, b) => (a.opacity ? 0 : 1) - (b.opacity ? 0 : 1) || a.width - b.width),
)

/** Three sides of the block, and the fourth as far as the line it sits on. */
function stopEdge({ length, half, lineHalf }) {
  return `M ${-length} ${-lineHalf} V ${-half} H 0 V ${half} H ${-length} V ${lineHalf}`
}

function hatch({ x, size }) {
  const y = -size / 2
  const mid = size / 2
  return (
    `M ${x} ${y + mid} L ${x + mid} ${y} M ${x} ${y + size} L ${x + size} ${y}` +
    ` M ${x + mid} ${y + size} L ${x + size} ${y + mid}`
  )
}
</script>

<template>
  <g class="vlan-links">
    <g
      v-for="figure in drawn"
      :key="figure.id"
      :opacity="figure.opacity"
      :data-vlan-link="figure.id"
    >
      <path
        v-if="figure.line"
        class="vlan-trunk"
        :class="{ 'vlan-trunk--partly-blocked': figure.line.partlyBlocked }"
        :d="figure.line.d"
        :stroke-width="figure.line.width"
        :stroke-dasharray="figure.line.blocked ? '9 6' : undefined"
      />
      <path
        v-for="stripe in figure.stripes"
        :key="stripe.id"
        class="vlan-stripe"
        :class="{ 'vlan-faded': isFaded(stripe.id) }"
        :data-vlan="stripe.id"
        :d="stripe.d"
        :stroke="stripe.color"
        :stroke-width="stripe.width"
        :stroke-dasharray="stripe.blocked ? '9 6' : undefined"
      />
      <path v-for="(d, i) in figure.edges" :key="i" class="vlan-edge" :d="d" />
      <g
        v-for="stop in figure.stops"
        :key="stop.id"
        :data-vlan-stop="stop.id"
        :transform="`translate(${stop.x} ${stop.y}) rotate(${stop.angle})`"
      >
        <rect
          :x="-stop.length"
          :y="-stop.half"
          :width="stop.length"
          :height="stop.half * 2"
          :fill="stop.color"
        />
        <path class="vlan-stop-edge" :d="stopEdge(stop)" />
      </g>
      <g
        v-for="(chip, i) in figure.chips"
        :key="i"
        data-vlan-chip
        :transform="`translate(${chip.x} ${chip.y}) rotate(${chip.angle})`"
      >
        <rect
          class="vlan-chip"
          :x="-chip.length / 2"
          :y="-chip.thickness / 2"
          :width="chip.length"
          :height="chip.thickness"
        />
        <template v-for="square in chip.squares" :key="square.id">
          <rect
            class="vlan-square"
            :class="{
              'vlan-square--empty': square.absent || square.blocked,
              'vlan-faded': isFaded(square.id),
            }"
            :x="square.x"
            :y="-square.size / 2"
            :width="square.size"
            :height="square.size"
            :fill="square.color"
          />
          <path
            v-if="square.blocked && !square.absent"
            class="vlan-hatch"
            :class="{ 'vlan-faded': isFaded(square.id) }"
            :d="hatch(square)"
            :stroke="square.color"
          />
          <rect
            v-if="square.absent && !isFaded(square.id)"
            class="vlan-absent"
            :x="square.x + 0.5"
            :y="-square.size / 2 + 0.5"
            :width="square.size - 1"
            :height="square.size - 1"
            :stroke="square.color"
          />
        </template>
      </g>
    </g>
  </g>
</template>

<style scoped>
.vlan-links {
  pointer-events: none;
}

.vlan-links path {
  fill: none;
  stroke-linejoin: miter;
}

/* No VLAN gets dark grey, so the line cannot pass for one. */
.vlan-trunk {
  stroke: #6b7280;
}

.vlan-trunk--partly-blocked {
  stroke: #a855f7;
}

.vlan-stripe.vlan-faded,
.vlan-hatch.vlan-faded {
  stroke: var(--p-content-border-color);
}

.vlan-square.vlan-faded {
  fill: var(--p-content-border-color);
}

.vlan-edge {
  stroke: var(--p-text-color);
  stroke-width: 1;
}

.vlan-stop-edge {
  stroke: #dc2626;
  stroke-width: 1;
  stroke-dasharray: 3 2;
}

.vlan-chip {
  fill: var(--p-content-background);
  stroke: var(--p-text-color);
  stroke-width: 1;
}

.vlan-square--empty {
  fill: none;
}

.vlan-hatch {
  stroke-width: 1.8;
}

.vlan-absent {
  fill: none;
  stroke-width: 1;
  stroke-dasharray: 2 1.5;
}
</style>
