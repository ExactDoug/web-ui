import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import NetworkMapVlanLinks from '@/components/network-maps/NetworkMapVlanLinks.vue'

const stripe = (id) => ({ id, d: 'M 0 0 L 9 0', width: 3, color: `#00000${id}`, blocked: false })
const stop = (id) => ({ id, x: 5, y: 0, angle: 0, length: 18, half: 10, lineHalf: 4, color: '#1' })
const figure = (id, width, extra = {}) => ({
  id,
  width,
  stripes: [stripe(1), stripe(2)],
  edges: [],
  stops: [],
  chips: [],
  line: null,
  ...extra,
})

function render(props) {
  return mount(
    {
      components: { NetworkMapVlanLinks },
      template: '<svg><NetworkMapVlanLinks v-bind="p" /></svg>',
      props: ['p'],
    },
    { props: { p: { dimmedOpacity: 0.2, isDimmed: () => false, ...props } } },
  )
}
const order = (w) => w.findAll('[data-vlan-link]').map((g) => g.attributes('data-vlan-link'))

describe('NetworkMapVlanLinks', () => {
  it('paints the widest line last, and dimmed ones first whatever their width', () => {
    const figures = [figure('wide', 20), figure('thin', 3), figure('mid', 8)]
    expect(order(render({ figures }))).toEqual(['thin', 'mid', 'wide'])

    const w = render({ figures, isDimmed: (id) => id === 'wide' })
    expect(order(w)).toEqual(['wide', 'thin', 'mid'])
    expect(w.get('[data-vlan-link="wide"]').attributes('opacity')).toBe('0.2')
    expect(w.get('[data-vlan-link="thin"]').attributes('opacity')).toBeUndefined()
  })

  it('keeps the color of the focused VLAN only, and hides the other stops', () => {
    const figures = [figure('l', 6, { stops: [stop(1), stop(2)] })]
    expect(render({ figures }).findAll('.vlan-faded')).toHaveLength(0)

    const w = render({ figures, focusedVlan: 2 })
    expect(w.get('[data-vlan="1"]').classes()).toContain('vlan-faded')
    expect(w.get('[data-vlan="2"]').classes()).not.toContain('vlan-faded')
    expect(w.findAll('[data-vlan-stop]').map((s) => s.attributes('data-vlan-stop'))).toEqual(['2'])
  })

  it('marks blocked and missing VLANs on a chip', () => {
    const square = (id, extra) => ({
      id,
      x: 0,
      size: 8,
      color: '#1',
      blocked: false,
      absent: false,
      ...extra,
    })
    const chips = [
      {
        x: 0,
        y: 0,
        angle: 0,
        length: 40,
        thickness: 14,
        squares: [square(1), square(2, { blocked: true }), square(3, { absent: true })],
      },
    ]
    const line = { d: 'M 0 0 L 9 0', width: 4, blocked: true, partlyBlocked: true }
    const w = render({ figures: [figure('l', 14, { stripes: [], line, chips })] })
    expect(w.findAll('.vlan-hatch')).toHaveLength(1)
    expect(w.findAll('.vlan-absent')).toHaveLength(1)
    expect(w.get('.vlan-trunk').classes()).toContain('vlan-trunk--partly-blocked')
  })
})
