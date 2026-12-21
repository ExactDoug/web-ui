// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { Buffer } from 'node:buffer'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import netxmsBrand from '../../vite-plugin-netxms-brand.js'

const VIRTUAL_ID = 'virtual:netxms-brand'
const HTML = ['<head>', '    <title>NetXMS Console</title>', '  </head>'].join('\n')
const posix = (file) => file.split(path.sep).join('/')
let brandsDir

function writeBrand(id, meta, files = {}) {
  const dir = path.join(brandsDir, id)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'index.js'), 'export default {}\n')
  fs.writeFileSync(path.join(dir, 'brand.json'), JSON.stringify(meta))
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), content)
  }
}

beforeAll(() => {
  brandsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'netxms-brands-'))
  writeBrand('netxms', { productName: 'NetXMS', htmlTitle: 'NetXMS Console' })
  writeBrand(
    'acme',
    {
      productName: 'Acme <Ops> & Co',
      favicon: { svg: 'favicon.svg', png: 'favicon-32.png', ico: 'favicon.ico' },
    },
    { 'favicon.svg': '<svg/>', 'favicon-32.png': 'PNG', 'favicon.ico': 'ICO' },
  )
  writeBrand(
    'phone',
    {
      productName: 'Phone',
      htmlTitle: 'Phone Console',
      homeScreen: {
        appleTouchIcon: 'touch.png',
        icon192: '192.png',
        icon512: '512.png',
        themeColor: '#112233',
        backgroundColor: '#ffffff',
      },
    },
    { 'touch.png': 'TOUCH', '192.png': 'SMALL', '512.png': 'LARGE' },
  )
  // A folder without a manifest is not a brand and must not be offered as one.
  fs.mkdirSync(path.join(brandsDir, 'not-a-brand'))
})

afterAll(() => {
  fs.rmSync(brandsDir, { recursive: true, force: true })
})

describe('netxmsBrand', () => {
  function load(brand) {
    const plugin = netxmsBrand({ brand, brandsDir })
    return plugin.load(plugin.resolveId(VIRTUAL_ID))
  }

  it('re-exports the selected manifest from a private id', () => {
    const plugin = netxmsBrand({ brand: 'acme', brandsDir })
    expect(plugin.resolveId(VIRTUAL_ID)).toBe(`\0${VIRTUAL_ID}`)
    const file = posix(path.join(brandsDir, 'acme', 'index.js'))
    expect(load('acme')).toBe(`export { default } from ${JSON.stringify(file)}\n`)
  })

  // Older envs may still say `default`.
  it.each([undefined, '', 'default'])('reads %j as the NetXMS brand', (value) => {
    expect(load(value)).toContain('/netxms/index.js')
  })

  describe('vendor logo', () => {
    function loadLogo(vendorBranding) {
      const plugin = netxmsBrand({ brand: 'acme', vendorBranding, brandsDir })
      return plugin.load(plugin.resolveId('virtual:netxms-vendor-logo'))
    }

    it('re-exports the shared NetXMS logo when the build sets VITE_VENDOR_BRANDING=true', () => {
      const file = posix(path.join(brandsDir, 'netxms-logo.png'))
      expect(loadLogo('true')).toBe(`export { default } from ${JSON.stringify(file)}\n`)
    })

    // An import that no code uses still puts the image into dist/.
    it.each([undefined, '', 'false', 'yes'])('imports no image for %j', (value) => {
      expect(loadLogo(value)).toBe('export default null\n')
    })
  })

  it('leaves every other id to the rest of the pipeline', () => {
    const plugin = netxmsBrand({ brand: 'netxms', brandsDir })
    expect(plugin.resolveId('vue')).toBeUndefined()
    expect(plugin.load('/some/file.js')).toBeUndefined()
  })

  it('fails on an unknown brand and lists the brands that exist', () => {
    expect(() => netxmsBrand({ brand: 'bogus', brandsDir })).toThrow(
      /unknown brand "bogus"\. Available: acme, netxms, phone$/,
    )
  })

  it('refuses ids that are not plain lowercase folder names', () => {
    expect(() => netxmsBrand({ brand: '../netxms', brandsDir })).toThrow(
      /unknown brand "\.\.\/netxms"/,
    )
    expect(() => netxmsBrand({ brand: 'ACME', brandsDir })).toThrow(/unknown brand "ACME"/)
  })

  describe('index.html', () => {
    const transform = (brand) => netxmsBrand({ brand, brandsDir }).transformIndexHtml(HTML)

    it('leaves the page as it is for a brand with this title and no favicon', () => {
      expect(transform('netxms')).toEqual({ html: HTML, tags: [] })
    })

    it('writes the product name as the title, escaped', () => {
      expect(transform('acme').html).toContain('<title>Acme &lt;Ops&gt; &amp; Co</title>')
    })

    it('inlines the favicons as icon links at the end of head, ICO, PNG, SVG', () => {
      const link = (attrs, content) => ({
        tag: 'link',
        attrs: {
          rel: 'icon',
          ...attrs,
          href: `data:${attrs.type};base64,${Buffer.from(content).toString('base64')}`,
        },
        injectTo: 'head',
      })
      expect(transform('acme').tags).toEqual([
        link({ type: 'image/x-icon' }, 'ICO'),
        link({ type: 'image/png', sizes: '32x32' }, 'PNG'),
        link({ type: 'image/svg+xml' }, '<svg/>'),
      ])
    })
  })

  describe('Home Screen files', () => {
    function build(brand, { base = '/', command = 'build' } = {}) {
      const plugin = netxmsBrand({ brand, brandsDir })
      plugin.configResolved({ base, command })
      const files = {}
      const context = { emitFile: ({ fileName, source }) => (files[fileName] = String(source)) }
      plugin.generateBundle.call(context, {}, {})
      const links = plugin.transformIndexHtml(HTML).tags.map(({ attrs }) => [attrs.rel, attrs.href])
      return { files, links }
    }

    it("writes the brand's icons and manifest, and links them", () => {
      const { files, links } = build('phone')
      expect(links).toEqual([
        ['apple-touch-icon', '/apple-touch-icon.png'],
        ['manifest', '/manifest.webmanifest'],
      ])
      expect(files).toMatchObject({
        'apple-touch-icon.png': 'TOUCH',
        'icons/icon-192.png': 'SMALL',
        'icons/icon-512.png': 'LARGE',
      })
      expect(JSON.parse(files['manifest.webmanifest'])).toMatchObject({
        id: '/',
        name: 'Phone Console',
        short_name: 'Phone',
        start_url: '/',
        display: 'standalone',
        theme_color: '#112233',
      })
    })

    it('keeps a sub-folder build inside its folder', () => {
      const { files, links } = build('phone', { base: '/console/' })
      expect(links.map(([, href]) => href)).toEqual([
        '/console/apple-touch-icon.png',
        '/console/manifest.webmanifest',
      ])
      const manifest = JSON.parse(files['manifest.webmanifest'])
      expect([manifest.id, manifest.start_url, manifest.scope]).toEqual(Array(3).fill('/console/'))
      expect(manifest.icons.map(({ src }) => src)).toEqual([
        '/console/icons/icon-192.png',
        '/console/icons/icon-512.png',
      ])
    })

    it('writes only a favicon.ico for a brand without a Home Screen icon', () => {
      expect(build('acme').files).toEqual({ 'favicon.ico': 'ICO' })
      expect(build('netxms').files).toEqual({})
    })

    it('links no files on the dev server, which does not serve them', () => {
      expect(build('phone', { command: 'serve' }).links).toEqual([])
    })
  })

  describe('bundle guard', () => {
    // generateBundle runs only when Vite writes a build, so this is the check every
    // `yarn build` makes, whatever import form brought another brand's file in.
    function generate(brand, moduleIds) {
      const plugin = netxmsBrand({ brand, brandsDir })
      const bundle = {
        'index.js': { type: 'chunk', moduleIds },
        'index.css': { type: 'asset' },
      }
      const context = {
        emitFile() {},
        error(message) {
          throw new Error(message)
        },
      }
      return () => plugin.generateBundle.call(context, {}, bundle)
    }
    const fileIn = (...parts) => path.join(brandsDir, ...parts)

    it('fails when a file of another brand reaches the bundle', () => {
      expect(generate('netxms', ['/src/main.js', fileIn('acme', 'logo.svg')])).toThrow(
        /Brand "acme" .*logo\.svg.* VITE_BUILD_VARIANT/,
      )
    })

    it('lets the selected brand, the shared files and core through', () => {
      const ids = [
        '/src/main.js',
        '\0virtual:netxms-brand',
        fileIn('index.js'),
        fileIn('vendor.js'),
        fileIn('acme', 'index.js'),
        `${fileIn('acme', 'logo.svg')}?url`,
      ]
      expect(generate('acme', ids)).not.toThrow()
    })
  })
})
