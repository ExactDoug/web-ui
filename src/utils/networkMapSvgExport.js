const SVG_NS = 'http://www.w3.org/2000/svg'
const TAGS = new Set([
  'g',
  'defs',
  'svg',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'title',
  'desc',
  'image',
  'use',
  'mask',
  'clipPath',
  'pattern',
  'linearGradient',
  'radialGradient',
  'stop',
])
const ATTRS = new Set([
  'id',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'd',
  'points',
  'width',
  'height',
  'transform',
  'viewBox',
  'preserveAspectRatio',
  'dx',
  'dy',
  'rotate',
  'textLength',
  'lengthAdjust',
  'maskUnits',
  'maskContentUnits',
  'clipPathUnits',
  'patternUnits',
  'patternContentUnits',
  'patternTransform',
  'gradientUnits',
  'gradientTransform',
  'spreadMethod',
  'offset',
  'fx',
  'fy',
  'fr',
])
const PAINT = [
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'opacity',
  'color',
  'clip-rule',
  'clip-path',
  'mask',
  'mask-type',
  'filter',
  'vector-effect',
  'paint-order',
  'stop-color',
  'stop-opacity',
  'visibility',
]
const TEXT_PAINT = [
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'text-anchor',
  'dominant-baseline',
  'alignment-baseline',
  'letter-spacing',
  'white-space',
]
const IMAGE_DATA =
  /^data:image\/(?:png|jpeg|gif|webp|bmp|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=\s]+$/i

function svgElement(doc, tag, attrs = {}) {
  const element = doc.createElementNS(SVG_NS, tag)
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value))
  return element
}

/** @param {{x:number,y:number,width:number,height:number}[]} boxes */
export function fullMapViewBox(boxes, padding = 24) {
  let x1 = Infinity
  let y1 = Infinity
  let x2 = -Infinity
  let y2 = -Infinity
  for (const { x, y, width, height } of boxes) {
    if (![x, y, width, height].every(Number.isFinite) || width < 0 || height < 0) {
      throw new Error('Invalid map bounds')
    }
    x1 = Math.min(x1, x)
    y1 = Math.min(y1, y)
    x2 = Math.max(x2, x + width)
    y2 = Math.max(y2, y + height)
  }
  if (!boxes.length) return { x: 0, y: 0, width: 1, height: 1 }
  const x = Math.floor(x1 - padding)
  const y = Math.floor(y1 - padding)
  return {
    x,
    y,
    width: Math.max(1, Math.ceil(x2 + padding) - x),
    height: Math.max(1, Math.ceil(y2 + padding) - y),
  }
}

function localPaint(value, doc) {
  // Computed styles can resolve an SVG fragment into an absolute document URL.
  return value.replace(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi, (_, ref) => {
    const url = new URL(ref, doc.baseURI)
    const here = new URL(doc.URL)
    if (
      !url.hash ||
      url.origin !== here.origin ||
      url.pathname !== here.pathname ||
      url.search !== here.search
    ) {
      throw new Error('External SVG paint reference is not supported')
    }
    return 'url(' + url.hash + ')'
  })
}

function blobAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Could not embed map image'))
    reader.readAsDataURL(blob)
  })
}

async function embeddedImage(href, resolveBlob) {
  if (IMAGE_DATA.test(href)) return href
  if (!href.startsWith('blob:')) throw new Error('External map images are not supported')
  const blob = resolveBlob(href)
  if (!blob) throw new Error('Map image is no longer available')
  const data = await blobAsDataUrl(blob)
  if (!IMAGE_DATA.test(data)) throw new Error('Unsupported map image format')
  return data
}

function copySvg(source, doc, images, { modelGroup = false } = {}) {
  if (source.namespaceURI !== SVG_NS || !TAGS.has(source.localName)) {
    throw new Error('Unsupported SVG element: ' + source.localName)
  }
  const copy = svgElement(doc, source.localName)
  for (const { name, value } of source.attributes) {
    if (ATTRS.has(name) && !(modelGroup && name === 'transform')) {
      copy.setAttribute(name, value)
    }
  }
  const style = source.ownerDocument.defaultView.getComputedStyle(source)
  for (const name of [
    ...PAINT,
    ...(source.localName === 'text' || source.localName === 'tspan' ? TEXT_PAINT : []),
  ]) {
    const value = style.getPropertyValue(name) || source.getAttribute(name)
    if (value) copy.style.setProperty(name, localPaint(value, source.ownerDocument))
  }
  const href = source.getAttribute('href') ?? source.getAttribute('xlink:href')
  if (href != null) {
    if (source.localName === 'image') images.push({ copy, href })
    else if (source.localName === 'use' && href.startsWith('#')) copy.setAttribute('href', href)
    else throw new Error('Unsupported SVG reference')
  }
  for (const child of source.childNodes) {
    if (child.nodeType === 1) copy.appendChild(copySvg(child, doc, images))
    else if (child.nodeType === 3) copy.appendChild(doc.createTextNode(child.nodeValue))
  }
  return copy
}

function copyLayer(layer, root, images, boxes) {
  if (!layer?.group || !layer?.svg) return
  const bounds = layer.group.getBBox()
  if (bounds.width || bounds.height) boxes.push(bounds)
  for (const child of layer.svg.children) {
    if (child === layer.group) {
      root.appendChild(copySvg(child, root.ownerDocument, images, { modelGroup: true }))
    } else if (child.localName === 'defs') {
      root.appendChild(copySvg(child, root.ownerDocument, images))
    }
  }
}

function drawEdge(root, edge, boxes, index) {
  const { points, color, width, dash, arrow } = edge
  if (
    points.length < 2 ||
    points.some((p) => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) ||
    !Number.isFinite(width) ||
    width <= 0
  ) {
    throw new Error('A network link has invalid geometry')
  }
  const margin = Math.max(width / 2, arrow ? 12 * Math.max(1, width) : 0)
  for (const { x, y } of points) {
    boxes.push({ x: x - margin, y: y - margin, width: margin * 2, height: margin * 2 })
  }
  const path = svgElement(root.ownerDocument, 'path', {
    d: points.map(({ x, y }, i) => (i ? 'L ' : 'M ') + x + ' ' + y).join(' '),
    fill: 'none',
    stroke: color,
    'stroke-width': width,
    'stroke-linejoin': 'round',
    'data-map-link': index,
  })
  if (dash && dash !== '0') path.setAttribute('stroke-dasharray', dash)
  root.appendChild(path)
  if (arrow) {
    const tip = points.at(-1)
    const prev = points
      .slice(0, -1)
      .reverse()
      .find((p) => p.x !== tip.x || p.y !== tip.y)
    if (!prev) return
    const length = Math.hypot(tip.x - prev.x, tip.y - prev.y)
    const dx = (tip.x - prev.x) / length
    const dy = (tip.y - prev.y) / length
    const size = Math.max(8, width * 3)
    const arrowPoints = [
      tip,
      { x: tip.x - dx * size - (dy * size) / 2, y: tip.y - dy * size + (dx * size) / 2 },
      { x: tip.x - dx * size + (dy * size) / 2, y: tip.y - dy * size - (dx * size) / 2 },
    ]
    root.appendChild(
      svgElement(root.ownerDocument, 'polygon', {
        points: arrowPoints.map((p) => p.x + ',' + p.y).join(' '),
        fill: color,
      }),
    )
  }
}

/**
 * Combines the existing SVG layers with model-coordinate network links. No screen-sized
 * canvas or viewport screenshot is involved. The supplied layers must be mounted in a document.
 */
export async function createFullMapSvg({ layers, edges, background, resolveBlob }) {
  const doc = layers.overlay.group.ownerDocument
  const root = svgElement(doc, 'svg')
  const boxes = []
  const images = []
  copyLayer(layers.backdrop, root, images, boxes)
  copyLayer(layers.leaders, root, images, boxes)
  const edgeGroup = svgElement(doc, 'g', { 'data-map-links': '' })
  edges.forEach((edge, index) => drawEdge(edgeGroup, edge, boxes, index))
  root.appendChild(edgeGroup)
  copyLayer(layers.overlay, root, images, boxes)
  const bounds = fullMapViewBox(boxes)
  root.setAttribute('viewBox', [bounds.x, bounds.y, bounds.width, bounds.height].join(' '))
  root.setAttribute('width', String(bounds.width))
  root.setAttribute('height', String(bounds.height))
  root.prepend(svgElement(doc, 'rect', { ...bounds, fill: background || '#ffffff' }))

  // Resolve each image only once, even when it is used by many map nodes or masks.
  const dataByHref = new Map()
  for (const { copy, href } of images) {
    if (!dataByHref.has(href)) dataByHref.set(href, await embeddedImage(href, resolveBlob))
    copy.setAttribute('href', dataByHref.get(href))
  }
  return new XMLSerializer().serializeToString(root)
}

export async function waitForSvgExport(ready, timeout = 15000) {
  const end = Date.now() + timeout
  while (!ready()) {
    if (Date.now() >= end) throw new Error('Map data or images did not finish loading')
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}
