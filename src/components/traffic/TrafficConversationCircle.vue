<script setup>
/**
 * Conversations of an observation point on a ring (see `@/utils/trafficConversations`). Hovering
 * a host or a line, or selecting a host, highlights its conversations.
 *
 * @event update:selectedKey {string|null} - a host or the empty area was clicked
 * @event open {ConversationHost} - a host was double-clicked
 * @event menu {MouseEvent, ConversationHost|null} - context menu requested
 */
import { computed, ref } from 'vue'
import { useChartTheme } from '@/utils/chartTheme'
import { useElementSize } from '@/composables/useElementSize'
import { formatBps, formatBytes } from '@/utils/trafficDisplay'
import {
  DENSE_CONVERSATION_COUNT,
  DOT_RADIUS,
  circleLayout,
  conversationPath,
  labelBox,
  lineWidthScale,
} from '@/utils/trafficConversations'

const props = defineProps({
  /** From `buildConversationModel`. */
  model: { type: Object, required: true },
  selectedKey: { type: String, default: null },
})

const emit = defineEmits(['update:selectedKey', 'open', 'menu'])

const MARGIN = 8
const FONT_SIZE = 12
const TEXT_HEIGHT = 16

const theme = useChartTheme()
const rootRef = ref(null)
const { width, height } = useElementSize(rootRef)

let canvasContext = null
function measure(text) {
  canvasContext ??= document.createElement('canvas').getContext('2d')
  if (!canvasContext) return text.length * 7
  const family = rootRef.value ? getComputedStyle(rootRef.value).fontFamily : 'sans-serif'
  canvasContext.font = `${FONT_SIZE}px ${family}`
  return canvasContext.measureText(text).width
}

const layout = computed(() => {
  if (!width.value || !height.value || !props.model.hosts.length) return null
  const result = circleLayout(props.model.hosts, {
    width: width.value - 2 * MARGIN,
    height: height.value - 2 * MARGIN,
    textHeight: TEXT_HEIGHT,
    measure,
  })
  return { ...result, cx: result.cx + MARGIN, cy: result.cy + MARGIN, offset: MARGIN }
})

function position(host) {
  const p = layout.value.placed.get(host.key)
  return { ...p, x: p.x + layout.value.offset, y: p.y + layout.value.offset }
}

const hostsByKey = computed(() => new Map(props.model.hosts.map((h) => [h.key, h])))

const applicationColors = computed(
  () => new Map(props.model.applications.map((app, i) => [app, theme.seriesColor(i)])),
)
const otherColor = computed(() => (theme.isDark.value ? '#7a7a7a' : '#a0a0a0'))
const ringColor = computed(() => (theme.isDark.value ? '#3d4654' : '#c8d2de'))
const matchedColor = computed(() => (theme.isDark.value ? '#5b9be0' : '#2060a8'))

const legend = computed(() => [
  ...props.model.applications.map((app) => ({ label: app, color: applicationColors.value.get(app) })),
  ...(props.model.hasOther ? [{ label: 'Other', color: otherColor.value }] : []),
])

const lines = computed(() => {
  if (!layout.value) return []
  const widthOf = lineWidthScale(props.model.conversations)
  const { cx, cy } = layout.value
  return props.model.conversations.map((c) => ({
    c,
    d: conversationPath(position(c.a), position(c.b), cx, cy),
    width: widthOf(c),
    color: applicationColors.value.get(c.application) ?? otherColor.value,
  }))
})

const hoverHostKey = ref(null)
const hoverConversationId = ref(null)

const focusHostKey = computed(() => hoverHostKey.value ?? props.selectedKey)
const hoverConversation = computed(
  () => props.model.conversations.find((c) => c.id === hoverConversationId.value) ?? null,
)
const focused = computed(() => focusHostKey.value != null || hoverConversation.value != null)

function isFocused(c) {
  return (
    c === hoverConversation.value ||
    c.a.key === focusHostKey.value ||
    c.b.key === focusHostKey.value
  )
}

const dimmedLines = computed(() => lines.value.filter((l) => focused.value && !isFocused(l.c)))
const focusedLines = computed(() => lines.value.filter((l) => !focused.value || isFocused(l.c)))
const normalOpacity = computed(() =>
  props.model.conversations.length > DENSE_CONVERSATION_COUNT ? 0.6 : 1,
)

const relatedKeys = computed(() => {
  const keys = new Set()
  if (focusHostKey.value != null) {
    keys.add(focusHostKey.value)
    for (const c of props.model.conversations) {
      if (c.a.key === focusHostKey.value) keys.add(c.b.key)
      else if (c.b.key === focusHostKey.value) keys.add(c.a.key)
    }
  } else if (hoverConversation.value) {
    keys.add(hoverConversation.value.a.key)
    keys.add(hoverConversation.value.b.key)
  }
  return keys
})

const hostMarks = computed(() => {
  if (!layout.value) return []
  return props.model.hosts.map((h) => {
    const p = position(h)
    const related = relatedKeys.value.has(h.key)
    const box = labelBox(p, TEXT_HEIGHT)
    return {
      h,
      p,
      box,
      showLabel: p.labelVisible || related,
      selected: h.key === focusHostKey.value,
      dimmed: focused.value && !related,
    }
  })
})

/** Host description, one fact per line. */
function describeHost(h) {
  const lines = [h.label !== h.ip ? `${h.label} (${h.ip})` : h.label]
  if (h.nodeId) lines.push(`Node: ${h.nodeName}`)
  lines.push(h.local ? 'Local host' : 'Remote host')
  lines.push(`${h.peers} ${h.peers === 1 ? 'peer' : 'peers'}`)
  lines.push(`Sent: ${formatBytes(h.bytesSent)}, received: ${formatBytes(h.bytesReceived)}`)
  return lines
}

function describeConversation(c) {
  const lines = [
    `${c.a.label} \u2192 ${c.b.label}: ${formatBytes(c.bytesAtoB)}`,
    `${c.b.label} \u2192 ${c.a.label}: ${formatBytes(c.bytesBtoA)}`,
    `${c.flows} ${c.flows === 1 ? 'flow' : 'flows'}, ${formatBps(c.throughput)}`,
  ]
  if (c.application) lines.push(`Application: ${c.application}`)
  return lines
}

const tooltip = ref(null)

function targetOf(event) {
  const element = event.target.closest?.('[data-host],[data-conversation]')
  return {
    hostKey: element?.dataset.host ?? null,
    conversationId: element?.dataset.conversation ?? null,
  }
}

function onMouseMove(event) {
  const { hostKey, conversationId } = targetOf(event)
  hoverHostKey.value = hostKey
  hoverConversationId.value = hostKey ? null : conversationId
  const host = hostKey ? hostsByKey.value.get(hostKey) : null
  const lines = host
    ? describeHost(host)
    : hoverConversation.value
      ? describeConversation(hoverConversation.value)
      : null
  if (!lines) {
    tooltip.value = null
    return
  }
  const bounds = rootRef.value.getBoundingClientRect()
  const x = event.clientX - bounds.left
  const y = event.clientY - bounds.top
  tooltip.value = { lines, x, y, flip: x > bounds.width / 2 }
}

function onMouseLeave() {
  hoverHostKey.value = null
  hoverConversationId.value = null
  tooltip.value = null
}

function onClick(event) {
  emit('update:selectedKey', targetOf(event).hostKey)
}

function onDoubleClick(event) {
  const host = hostsByKey.value.get(targetOf(event).hostKey)
  if (host) emit('open', host)
}

function onContextMenu(event) {
  event.preventDefault()
  tooltip.value = null
  emit('menu', event, hostsByKey.value.get(targetOf(event).hostKey) ?? null)
}

defineExpose({ describeHost })
</script>

<template>
  <div class="conversation-circle">
    <!-- Pointer-only canvas; the host list and actions are also reachable from the view. -->
    <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions, vuejs-accessibility/click-events-have-key-events, vuejs-accessibility/mouse-events-have-key-events -->
    <div
      ref="rootRef"
      class="conversation-circle__plot"
      @mousemove="onMouseMove"
      @mouseleave="onMouseLeave"
      @click="onClick"
      @dblclick="onDoubleClick"
      @contextmenu="onContextMenu"
    >
      <svg
        v-if="layout"
        :width="width"
        :height="height"
        role="img"
        :aria-label="`Conversations between ${model.hosts.length} hosts`"
      >
        <circle
          :cx="layout.cx"
          :cy="layout.cy"
          :r="layout.radius"
          fill="none"
          :stroke="ringColor"
          stroke-width="1"
        />
        <g fill="none" stroke-linecap="round">
          <path
            v-for="l in dimmedLines"
            :key="l.c.id"
            :d="l.d"
            :stroke="l.color"
            :stroke-width="l.width"
            stroke-opacity="0.14"
          />
          <g v-for="l in focusedLines" :key="l.c.id" :data-conversation="l.c.id">
            <path
              :d="l.d"
              :stroke="l.color"
              :stroke-width="l.width"
              :stroke-opacity="focused ? 1 : normalOpacity"
            />
            <path
              :d="l.d"
              stroke="transparent"
              :stroke-width="l.width + 6"
              class="conversation-circle__hit"
            />
          </g>
        </g>
        <g
          v-for="m in hostMarks"
          :key="m.h.key"
          :data-host="m.h.key"
          class="conversation-circle__host"
        >
          <circle
            :cx="m.p.x"
            :cy="m.p.y"
            :r="DOT_RADIUS"
            :fill="m.h.nodeId ? matchedColor : otherColor"
          />
          <circle :cx="m.p.x" :cy="m.p.y" :r="DOT_RADIUS + 3" fill="transparent" />
          <template v-if="m.showLabel">
            <rect
              v-if="m.selected"
              :x="m.box.x - 3"
              :y="m.box.y"
              :width="m.box.width + 6"
              :height="m.box.height"
              rx="3"
              class="conversation-circle__selection"
            />
            <text
              :x="m.p.leftSide ? m.box.x + m.box.width : m.box.x"
              :y="m.p.y"
              :text-anchor="m.p.leftSide ? 'end' : 'start'"
              dominant-baseline="central"
              :class="{
                'conversation-circle__label--selected': m.selected,
                'conversation-circle__label--dimmed': m.dimmed,
              }"
              class="conversation-circle__label"
            >
              {{ m.p.text }}
            </text>
          </template>
        </g>
      </svg>
      <div
        v-if="tooltip"
        class="conversation-circle__tooltip"
        :style="{
          top: `${tooltip.y + 14}px`,
          left: tooltip.flip ? 'auto' : `${tooltip.x + 14}px`,
          right: tooltip.flip ? `calc(100% - ${tooltip.x - 14}px)` : 'auto',
        }"
      >
        <div v-for="(line, i) in tooltip.lines" :key="i">{{ line }}</div>
      </div>
    </div>
    <ul v-if="legend.length" class="conversation-circle__legend">
      <li v-for="item in legend" :key="item.label">
        <span class="conversation-circle__swatch" :style="{ background: item.color }" />
        {{ item.label }}
      </li>
    </ul>
  </div>
</template>

<style scoped>
.conversation-circle {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-height: 0;
}

.conversation-circle__plot {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.conversation-circle__plot svg {
  position: absolute;
  inset: 0;
  font-size: 12px;
}

.conversation-circle__hit {
  pointer-events: stroke;
}

.conversation-circle__host {
  cursor: pointer;
}

.conversation-circle__label {
  fill: var(--p-text-color);
}

.conversation-circle__label--dimmed {
  fill: var(--p-text-muted-color);
  opacity: 0.6;
}

.conversation-circle__label--selected {
  fill: var(--p-highlight-color);
}

.conversation-circle__selection {
  fill: var(--p-highlight-background);
}

.conversation-circle__tooltip {
  position: absolute;
  z-index: 1;
  max-width: 28rem;
  padding: 0.375rem 0.5rem;
  border: 1px solid var(--p-content-border-color);
  border-radius: 6px;
  background: var(--p-content-background);
  box-shadow: 0 2px 8px rgb(0 0 0 / 15%);
  font-size: 0.75rem;
  line-height: 1.4;
  pointer-events: none;
  white-space: nowrap;
}

.conversation-circle__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
}

.conversation-circle__legend li {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
}

.conversation-circle__swatch {
  width: 0.75rem;
  height: 0.75rem;
  border-radius: 2px;
}
</style>
