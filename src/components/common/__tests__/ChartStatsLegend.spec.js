import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import ChartStatsLegend from '@/components/common/ChartStatsLegend.vue'

describe('ChartStatsLegend', () => {
  it('marks a series the server could not read as one muted entry with no figures', () => {
    const wrapper = mount(ChartStatsLegend, {
      props: {
        series: [
          { name: 'CPU', color: '#22c55e', unit: '%', points: [[1, 40]] },
          { name: 'Swap', color: '#ef4444', unit: '%', points: [], unavailable: true },
        ],
      },
    })
    const [readable, missing] = wrapper.findAll('tbody tr')

    expect(readable.classes()).not.toContain('chart-legend__row--unavailable')
    expect(missing.classes()).toContain('chart-legend__row--unavailable')
    expect(missing.find('th').text()).toBe('Swap(unavailable)')
    expect(missing.find('.chart-legend__swatch--hollow').exists()).toBe(true)
    expect(missing.findAll('td').map((c) => c.text())).toEqual(['-', '-', '-', '-', '-'])
  })
})
