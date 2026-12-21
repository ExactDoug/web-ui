<script setup>
/**
 * Graph of hosts and who talks to whom (arrows from client to server), from
 * `buildConversationGraph`. Elements keep their place across refreshes; new peers appear on a
 * circle around the host that brought them, and only a new map is laid out.
 *
 * @event toggle {string} - a host or group element was double-clicked
 * @event menu {MouseEvent, string} - context menu requested on an element
 */
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import cytoscape from 'cytoscape'
import { useChartTheme } from '@/utils/chartTheme'
import { formatBytes } from '@/utils/trafficDisplay'
import { GROUP_PREFIX, edgeWidth } from '@/utils/trafficConversationMap'

const props = defineProps({
  graph: { type: Object, required: true },
  rootKey: { type: String, required: true },
  expandedKeys: { type: Set, required: true },
})

const emit = defineEmits(['toggle', 'menu'])

const EXPANSION_RADIUS = 180

const theme = useChartTheme()
const containerRef = ref(null)
const cy = shallowRef(null)
const tooltip = ref(null)
let resizeObserver = null

function colors() {
  const dark = theme.isDark.value
  return {
    text: theme.ink.value.text,
    textBackground: dark ? '#18181b' : '#ffffff',
    host: dark ? '#7a7a7a' : '#a0a0a0',
    node: dark ? '#5b9be0' : '#2060a8',
    edge: dark ? '#6b7280' : '#9ca3af',
    expanded: theme.palette.value[2],
    selected: theme.palette.value[1],
  }
}

function buildStyle() {
  const c = colors()
  return [
    {
      selector: 'node',
      style: {
        width: 16,
        height: 16,
        'background-color': c.host,
        label: 'data(label)',
        'font-size': 11,
        color: c.text,
        'text-valign': 'bottom',
        'text-margin-y': 4,
        'text-background-color': c.textBackground,
        'text-background-opacity': 0.75,
        'text-background-padding': 1,
        'text-max-width': 180,
        'text-wrap': 'ellipsis',
      },
    },
    {
      selector: 'node[kind = "node"]',
      style: { shape: 'round-rectangle', width: 22, height: 22, 'background-color': c.node },
    },
    {
      selector: 'node[kind = "group"]',
      style: {
        shape: 'round-rectangle',
        width: 'data(width)',
        height: 22,
        'background-opacity': 0,
        'border-width': 1,
        'border-style': 'dashed',
        'border-color': c.edge,
        'text-valign': 'center',
        'text-margin-y': 0,
        'text-background-opacity': 0,
      },
    },
    { selector: 'node.expanded', style: { 'border-width': 3, 'border-color': c.expanded } },
    {
      selector: 'node:selected',
      style: { 'border-width': 3, 'border-color': c.selected, 'border-style': 'solid' },
    },
    {
      selector: 'edge',
      style: {
        width: 'data(width)',
        'line-color': c.edge,
        'target-arrow-color': c.edge,
        'target-arrow-shape': 'triangle',
        'arrow-scale': 0.8,
        'curve-style': 'bezier',
        label: 'data(label)',
        'font-size': 9,
        color: c.text,
        'text-rotation': 'autorotate',
        'text-background-color': c.textBackground,
        'text-background-opacity': 0.8,
        'text-background-padding': 1,
      },
    },
    {
      selector: 'edge[kind = "group"]',
      style: { 'line-style': 'dashed', 'target-arrow-shape': 'none', width: 1, label: '' },
    },
  ]
}

function hostTooltip(h) {
  const lines = [h.nodeId && h.nodeName ? `${h.nodeName}` : h.label]
  if (h.nodeId && h.nodeName && h.label !== h.nodeName) lines.push(h.label)
  if (h.ip && h.ip !== h.label) lines.push(h.ip)
  if (h.vlan) lines.push(`VLAN ${h.vlan}`)
  lines.push(
    props.expandedKeys.has(h.key) ? 'Double-click to hide peers' : 'Double-click to show peers',
  )
  return lines
}

function desiredElements() {
  const { hosts, edges, groups } = props.graph
  const maxBytes = Math.max(1, ...edges.map((e) => e.bytes))
  const nodes = [...hosts.values()].map((h) => ({
    group: 'nodes',
    data: {
      id: h.key,
      parentKey: h.parentKey,
      kind: h.nodeId ? 'node' : 'host',
      label: h.nodeId && h.nodeName ? h.nodeName : h.vlan ? `${h.label} [${h.vlan}]` : h.label,
      tooltip: hostTooltip(h),
    },
    classes: props.expandedKeys.has(h.key) ? 'expanded' : '',
  }))
  for (const [key, count] of groups) {
    nodes.push({
      group: 'nodes',
      data: {
        id: GROUP_PREFIX + key,
        parentKey: key,
        kind: 'group',
        label: `${count} other ${count === 1 ? 'host' : 'hosts'}`,
        width: 24 + 6.5 * `${count} other hosts`.length,
        tooltip: ['Double-click to show all peers'],
      },
    })
  }
  const links = edges.map((e) => ({
    group: 'edges',
    data: {
      id: e.id,
      source: e.client,
      target: e.server,
      width: edgeWidth(e.bytes, maxBytes),
      label: `${formatBytes(e.bytes)}, ${e.flows} ${e.flows === 1 ? 'flow' : 'flows'}`,
    },
  }))
  for (const key of groups.keys()) {
    links.push({
      group: 'edges',
      data: { id: `group\u0001${key}`, source: key, target: GROUP_PREFIX + key, kind: 'group' },
    })
  }
  return [...nodes, ...links]
}

/**
 * New elements go on a circle around the element that brought them, once that one has a place.
 *
 * @param {Set<string>} addedIds
 */
function placeNew(addedIds) {
  const instance = cy.value
  const pending = new Map()
  for (const id of addedIds) {
    const parent = instance.getElementById(id).data('parentKey') ?? null
    if (!pending.has(parent)) pending.set(parent, [])
    pending.get(parent).push(id)
  }
  const placed = new Set()
  const hasPlace = (key) => key && (!addedIds.has(key) || placed.has(key))
  while (pending.size) {
    let parent = [...pending.keys()].find(hasPlace)
    if (parent === undefined) parent = pending.keys().next().value
    const ids = pending.get(parent)
    pending.delete(parent)
    const anchor = parent ? instance.getElementById(parent) : null
    const center = anchor?.nonempty() ? anchor.position() : rootPosition()
    ids.forEach((id, i) => {
      const angle = (2 * Math.PI * i) / ids.length
      instance.getElementById(id).position({
        x: center.x + EXPANSION_RADIUS * Math.cos(angle),
        y: center.y + EXPANSION_RADIUS * Math.sin(angle),
      })
      placed.add(id)
    })
  }
}

function rootPosition() {
  const root = cy.value.getElementById(props.rootKey)
  return root.nonempty() ? root.position() : { x: 0, y: 0 }
}

let laidOutRoot = null

function sync() {
  const instance = cy.value
  if (!instance) return
  const wanted = desiredElements()
  const wantedIds = new Set(wanted.map((e) => e.data.id))
  instance.batch(() => {
    instance.elements().forEach((el) => {
      if (!wantedIds.has(el.id())) el.remove()
    })
  })
  const added = new Set()
  instance.batch(() => {
    for (const element of wanted) {
      const existing = instance.getElementById(element.data.id)
      if (existing.nonempty()) {
        existing.data(element.data)
        if (element.group === 'nodes') existing.classes(element.classes ?? '')
      } else {
        instance.add(element)
        if (element.group === 'nodes') added.add(element.data.id)
      }
    }
  })

  // A new map (or a new root) starts from the root, then a force-directed layout spreads it.
  if (laidOutRoot !== props.rootKey) {
    laidOutRoot = props.rootKey
    instance.getElementById(props.rootKey).position({ x: 0, y: 0 })
    added.delete(props.rootKey)
    placeNew(added)
    instance
      .layout({ name: 'cose', animate: false, randomize: false, nodeRepulsion: () => 8000 })
      .run()
    fit()
  } else if (added.size) {
    placeNew(added)
  }
}

function onTooltip(event) {
  const element = event.target
  const lines = element.data('tooltip')
  if (!lines) return
  const p = event.renderedPosition
  tooltip.value = { lines, x: p.x, y: p.y, flip: p.x > containerRef.value.clientWidth / 2 }
}

onMounted(() => {
  cy.value = cytoscape({
    container: containerRef.value,
    style: buildStyle(),
    minZoom: 0.2,
    maxZoom: 3,
    selectionType: 'single',
    boxSelectionEnabled: false,
  })
  cy.value.on('dblclick', 'node', (event) => emit('toggle', event.target.id()))
  cy.value.on('cxttap', 'node', (event) => {
    event.target.select()
    tooltip.value = null
    emit('menu', event.originalEvent, event.target.id())
  })
  cy.value.on('mouseover', 'node', onTooltip)
  cy.value.on('mouseout', 'node', () => {
    tooltip.value = null
  })
  cy.value.on('drag pan zoom', () => {
    tooltip.value = null
  })
  // The container may get its size after the first layout; the first real size fits the map.
  let sized = false
  resizeObserver = new ResizeObserver(() => {
    cy.value?.resize()
    if (!sized && containerRef.value?.clientWidth) {
      sized = true
      fit()
    }
  })
  resizeObserver.observe(containerRef.value)
  sync()
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  cy.value?.destroy()
  cy.value = null
})

watch(() => [props.graph, props.expandedKeys], sync)
watch(
  () => theme.isDark.value,
  () => cy.value?.style(buildStyle()),
)

/** A small map is not blown up past a readable size. */
const MAX_FIT_ZOOM = 1.2

function fit() {
  const instance = cy.value
  if (!instance) return
  instance.fit(undefined, 40)
  if (instance.zoom() > MAX_FIT_ZOOM) {
    instance.zoom(MAX_FIT_ZOOM)
    instance.center()
  }
}

defineExpose({ fit })
</script>

<template>
  <div class="conversation-map">
    <div ref="containerRef" class="conversation-map__canvas" @contextmenu.prevent />
    <div
      v-if="tooltip"
      class="conversation-map__tooltip"
      :style="{
        top: `${tooltip.y + 16}px`,
        left: tooltip.flip ? 'auto' : `${tooltip.x + 16}px`,
        right: tooltip.flip ? `calc(100% - ${tooltip.x - 16}px)` : 'auto',
      }"
    >
      <div v-for="(line, i) in tooltip.lines" :key="i">{{ line }}</div>
    </div>
  </div>
</template>

<style scoped>
.conversation-map {
  position: relative;
  min-height: 0;
}

.conversation-map__canvas {
  position: absolute;
  inset: 0;
}

.conversation-map__tooltip {
  position: absolute;
  z-index: 1;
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
</style>
