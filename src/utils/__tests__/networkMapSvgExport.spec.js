import { describe, expect, it } from 'vitest'
import { createFullMapSvg, fullMapViewBox } from '../networkMapSvgExport'

const NS = 'http://www.w3.org/2000/svg'

function layer(markup, bounds) {
  const svg = document.createElementNS(NS, 'svg')
  svg.innerHTML = markup
  document.body.append(svg)
  const group = svg.querySelector('g')
  group.getBBox = () => bounds
  return { svg, group }
}

const parse = (svg) => new DOMParser().parseFromString(svg, 'image/svg+xml')

describe('full-map SVG export', () => {
  it('includes negative positions and a remote endpoint in model coordinates', () => {
    expect(
      fullMapViewBox(
        [
          { x: -120, y: -30, width: 40, height: 20 },
          { x: 9000, y: 7000, width: 20, height: 50 },
        ],
        10,
      ),
    ).toEqual({ x: -130, y: -40, width: 9160, height: 7100 })
    expect(fullMapViewBox([])).toEqual({ x: 0, y: 0, width: 1, height: 1 })
    expect(() => fullMapViewBox([{ x: NaN, y: 0, width: 1, height: 1 }])).toThrow()
  })

  it('retains vector nodes, link bends and labels, ignoring viewport transforms', async () => {
    const overlay = layer(
      '<defs><mask id="icon"><rect width="1" height="1" fill="white"/></mask></defs>' +
        '<g transform="translate(200 400) scale(0.15)"><g transform="translate(-100 0)">' +
        '<rect width="40" height="20" mask="url(#icon)"/><text>Switch &amp; router</text>' +
        '</g><text x="9000" y="7000">Endpoint</text></g>',
      { x: -100, y: 0, width: 9200, height: 7020 },
    )
    try {
      const svg = await createFullMapSvg({
        layers: { overlay },
        edges: [
          {
            points: [
              { x: -100, y: 10 },
              { x: 100, y: 800 },
              { x: 9000, y: 7000 },
            ],
            color: '#123456',
            width: 2,
            dash: '6 3',
            arrow: true,
          },
        ],
        background: '#ffffff',
      })
      const doc = parse(svg)
      expect(doc.querySelector('parsererror')).toBeNull()
      expect(doc.querySelector('mask#icon')).not.toBeNull()
      expect(doc.querySelector('[data-map-link]').getAttribute('d')).toBe(
        'M -100 10 L 100 800 L 9000 7000',
      )
      expect(doc.querySelector('[data-map-link]').getAttribute('stroke-dasharray')).toBe('6 3')
      expect(doc.querySelector('polygon')).not.toBeNull()
      expect(doc.documentElement.textContent).toContain('Switch & router')
      expect(doc.documentElement.textContent).toContain('Endpoint')
      expect(svg).not.toContain('scale(0.15)')
      expect(svg).toContain('translate(-100 0)')
      expect(Number(doc.documentElement.getAttribute('width'))).toBeGreaterThan(9000)
    } finally {
      overlay.svg.remove()
    }
  })

  it('embeds local image blobs and rejects external images and executable elements', async () => {
    const overlay = layer('<g><image href="blob:local" width="16" height="16"/></g>', {
      x: 0,
      y: 0,
      width: 16,
      height: 16,
    })
    try {
      const options = {
        layers: { overlay },
        edges: [],
        background: '#fff',
        resolveBlob: () => new Blob(['image'], { type: 'image/png' }),
      }
      const svg = await createFullMapSvg(options)
      expect(parse(svg).querySelector('image').getAttribute('href')).toMatch(
        /^data:image\/png;base64,/,
      )
      overlay.group.querySelector('image').setAttribute('href', 'https://example.test/image.png')
      await expect(createFullMapSvg(options)).rejects.toThrow('External map images')
      overlay.group.innerHTML = '<script>throw new Error("unsafe")</script>'
      await expect(createFullMapSvg(options)).rejects.toThrow('Unsupported SVG element')
    } finally {
      overlay.svg.remove()
    }
  })

  it('fails instead of silently dropping invalid link geometry', async () => {
    const overlay = layer('<g><text>Node</text></g>', { x: 0, y: 0, width: 40, height: 20 })
    try {
      await expect(
        createFullMapSvg({
          layers: { overlay },
          edges: [{ points: [null, { x: 10, y: 10 }], color: '#000', width: 1 }],
        }),
      ).rejects.toThrow('invalid geometry')
    } finally {
      overlay.svg.remove()
    }
  })
})
