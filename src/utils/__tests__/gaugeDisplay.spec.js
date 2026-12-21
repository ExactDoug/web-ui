import { describe, it, expect } from 'vitest'
import {
  GAUGE_COLOR_MODE,
  gaugeFillSegments,
  gaugeItemColor,
  gaugeRange,
  rulerTicks,
  zoneBands,
} from '@/utils/gaugeDisplay'
import { getStatusHexColor } from '@/utils/objectUtils'

const RED = getStatusHexColor(4)
const YELLOW = getStatusHexColor(1)
const GREEN = getStatusHexColor(0)

// Legacy GaugeConfig defaults.
const DEFAULT_ZONES = {
  minValue: 0,
  maxValue: 100,
  leftRedZone: 0,
  leftYellowZone: 0,
  rightYellowZone: 70,
  rightRedZone: 90,
}
const BOTH_SIDES = { ...DEFAULT_ZONES, leftRedZone: 10, leftYellowZone: 20 }

const near = (segments) =>
  segments.map((s) => ({ ...s, from: +s.from.toFixed(4), to: +s.to.toFixed(4) }))

describe('gaugeRange', () => {
  it('falls back to a span of 100 when max does not exceed min', () => {
    expect(gaugeRange({ minValue: 50, maxValue: 50 })).toEqual({ min: 50, max: 150 })
  })
})

describe('zoneBands', () => {
  it('leaves out the empty left zones of the defaults', () => {
    expect(zoneBands(DEFAULT_ZONES, gaugeRange(DEFAULT_ZONES))).toEqual([
      { from: 0, to: 0.7, color: GREEN },
      { from: 0.7, to: 0.9, color: YELLOW },
      { from: 0.9, to: 1, color: RED },
    ])
  })

  it('clamps zone limits to the range', () => {
    const cfg = { ...DEFAULT_ZONES, maxValue: 80 }
    expect(near(zoneBands(cfg, gaugeRange(cfg)))).toEqual([
      { from: 0, to: 0.875, color: GREEN },
      { from: 0.875, to: 1, color: YELLOW },
    ])
  })
})

describe('gaugeFillSegments', () => {
  it('fills with every zone the value passes in zone mode', () => {
    const item = { value: 89.78 }
    expect(near(gaugeFillSegments(item, DEFAULT_ZONES, gaugeRange(DEFAULT_ZONES)))).toEqual([
      { from: 0, to: 0.7, color: GREEN },
      { from: 0.7, to: 0.8978, color: YELLOW },
    ])
  })

  it('fills in one color outside zone mode', () => {
    const cfg = { ...BOTH_SIDES, colorMode: GAUGE_COLOR_MODE.DATA_SOURCE }
    expect(gaugeFillSegments({ value: 36.35, color: '#2ec27e' }, cfg, gaugeRange(cfg))).toEqual([
      { from: 0, to: 0.3635, color: '#2ec27e' },
    ])
  })

  it('has nothing to fill at or below the minimum', () => {
    expect(gaugeFillSegments({ value: -5 }, DEFAULT_ZONES, gaugeRange(DEFAULT_ZONES))).toEqual([])
  })
})

describe('gaugeItemColor', () => {
  const range = gaugeRange(BOTH_SIDES)

  it('takes the zone the value is in', () => {
    expect(gaugeItemColor({ value: 0.6 }, BOTH_SIDES, range)).toBe(RED)
    expect(gaugeItemColor({ value: 15 }, BOTH_SIDES, range)).toBe(YELLOW)
    expect(gaugeItemColor({ value: 50 }, BOTH_SIDES, range)).toBe(GREEN)
    expect(gaugeItemColor({ value: 70 }, BOTH_SIDES, range)).toBe(YELLOW)
    expect(gaugeItemColor({ value: 100 }, BOTH_SIDES, range)).toBe(RED)
    expect(gaugeItemColor({ value: 250 }, BOTH_SIDES, range)).toBe(RED)
  })

  it('reads the other color modes from the config or the item', () => {
    const item = { value: 50, color: '#123456', thresholdSeverity: 3 }
    expect(gaugeItemColor(item, { colorMode: 1, customColor: '#abcdef' }, range)).toBe('#abcdef')
    expect(gaugeItemColor(item, { colorMode: 2 }, range)).toBe(getStatusHexColor(3))
    expect(gaugeItemColor(item, { colorMode: 3 }, range)).toBe('#123456')
  })
})

describe('rulerTicks', () => {
  const values = (ticks) => ticks.map((t) => t.label)

  it('picks a 1, 2 or 5 step that fits the count', () => {
    expect(values(rulerTicks(0, 100, 10))).toEqual([
      '0',
      '10',
      '20',
      '30',
      '40',
      '50',
      '60',
      '70',
      '80',
      '90',
      '100',
    ])
    expect(values(rulerTicks(0, 100, 5))).toEqual(['0', '20', '40', '60', '80', '100'])
    expect(values(rulerTicks(0, 100, 3))).toEqual(['0', '50', '100'])
  })

  it('keeps the decimals a small step needs', () => {
    expect(values(rulerTicks(0, 1, 4))).toEqual(['0.0', '0.5', '1.0'])
    expect(values(rulerTicks(0, 0.3, 3))).toEqual(['0.0', '0.1', '0.2', '0.3'])
  })

  it('starts at the first step inside a range that does not begin on one', () => {
    const ticks = rulerTicks(15, 95, 4)
    expect(values(ticks)).toEqual(['20', '40', '60', '80'])
    expect(ticks[0].fraction).toBeCloseTo(5 / 80)
  })

  it('shortens large values', () => {
    expect(values(rulerTicks(0, 2e9, 2))).toEqual(['0', '1 G', '2 G'])
  })

  it('gives nothing for an empty range', () => {
    expect(rulerTicks(5, 5, 4)).toEqual([])
  })
})
