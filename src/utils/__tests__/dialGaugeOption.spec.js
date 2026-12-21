import { describe, it, expect } from 'vitest'
import { dialGaugeOption, zoneBandStops } from '../dialGaugeOption'

const GREEN = '#4abf76'
const YELLOW = '#e9d401'
const RED = '#b91c1c'
const ZONES = [
  { from: 0, to: 0.7, color: GREEN },
  { from: 0.7, to: 0.9, color: YELLOW },
  { from: 0.9, to: 1, color: RED },
]
const ink = { text: '#52514e', muted: '#898781', grid: '#e1e0d9' }

function dial(overrides = {}) {
  return dialGaugeOption({
    value: 89.82,
    text: '89.82',
    name: 'Root FS used %',
    showName: true,
    unavailable: false,
    color: YELLOW,
    bands: ZONES,
    range: { min: 0, max: 100 },
    ink,
    width: 350,
    height: 230,
    ...overrides,
  })
}

const track = (option) => option.series.at(-1)

describe('zoneBandStops', () => {
  it('colours each zone and leaves a small gap where two meet', () => {
    expect(zoneBandStops(ZONES)).toEqual([
      [0.695, GREEN],
      [0.705, 'transparent'],
      [0.895, YELLOW],
      [0.905, 'transparent'],
      [1, RED],
    ])
  })

  it('leaves the scale outside every zone empty', () => {
    expect(zoneBandStops([{ from: 0.2, to: 0.5, color: YELLOW }])).toEqual([
      [0.2, 'transparent'],
      [0.5, YELLOW],
      [1, 'transparent'],
    ])
  })
})

describe('dialGaugeOption', () => {
  it('fills the track to the value in the given colour, with a short arrow off the centre', () => {
    const dial89 = track(dial())
    expect(dial89.progress).toMatchObject({
      show: true,
      roundCap: true,
      itemStyle: { color: YELLOW },
    })
    expect(dial89.axisLine.lineStyle.color).toEqual([[1, ink.grid]])
    expect(dial89.pointer.show).toBe(true)
    // The arrow starts past the value text in the middle.
    expect(Math.abs(dial89.pointer.offsetCenter[1])).toBeGreaterThan(dial89.radius / 2)
    expect(dial89.detail.formatter()).toBe('89.82')
    expect(dial89.data).toEqual([{ value: 89.82, name: 'Root FS used %' }])
  })

  it('draws the zones as a band outside the track, and none without zones', () => {
    const option = dial()
    expect(option.series).toHaveLength(2)
    expect(option.series[0].radius).toBeGreaterThan(track(option).radius)
    expect(option.series[0].axisLine.lineStyle.color).toEqual(zoneBandStops(ZONES))

    expect(dial({ bands: [] }).series).toHaveLength(1)
  })

  it('puts the scale outside the band', () => {
    const option = dial()
    const labelRadius = track(option).radius - track(option).axisLabel.distance
    expect(labelRadius).toBeGreaterThan(option.series[0].radius)
  })

  it('fills nothing and draws no arrow for an unavailable value', () => {
    const option = track(dial({ value: 0, text: 'Unavailable', unavailable: true }))
    expect(option.progress.show).toBe(false)
    expect(option.pointer.show).toBe(false)
    expect(option.detail.color).toBe(ink.muted)
  })

  it('fills nothing at the bottom of the range', () => {
    expect(track(dial({ value: 0 })).progress.show).toBe(false)
  })

  it('hides the name when the legend is off', () => {
    expect(track(dial({ showName: false })).title.show).toBe(false)
  })

  it.each([
    [350, 230],
    [700, 230],
    [200, 300],
    [120, 90],
  ])('stays inside a %i x %i cell', (width, height) => {
    const option = dial({ width, height })
    const dialSeries = track(option)
    const [cx, cy] = dialSeries.center
    const labelRadius = dialSeries.radius - dialSeries.axisLabel.distance
    const outer = Math.max(labelRadius, option.series[0].radius)

    expect(cy - labelRadius - dialSeries.axisLabel.fontSize / 2).toBeGreaterThanOrEqual(0)
    expect(
      cy + dialSeries.title.offsetCenter[1] + dialSeries.title.fontSize / 2,
    ).toBeLessThanOrEqual(height)
    // The sweep passes 180 and 0 degrees, so the band reaches the sides.
    expect(cx - option.series[0].radius).toBeGreaterThanOrEqual(0)
    expect(cx + outer * Math.cos(Math.PI / 6)).toBeLessThanOrEqual(width)
  })

  it('keeps the scale clear of the band on a small dial', () => {
    const option = dial({ width: 160, height: 120 })
    const labelRadius = track(option).radius - track(option).axisLabel.distance
    const bandOuter = option.series[0].radius
    expect(labelRadius - track(option).axisLabel.fontSize / 2).toBeGreaterThan(bandOuter)
  })

  it('shrinks a long value to fit inside the track', () => {
    const short = track(dial({ text: '62 %' })).detail.fontSize
    const long = track(dial({ text: '1234567.89 MB/s' })).detail.fontSize
    expect(long).toBeLessThan(short)
    expect(long * 0.6 * 15).toBeLessThanOrEqual(2 * track(dial()).radius)
  })

  it('scales with the cell', () => {
    expect(track(dial({ width: 700, height: 460 })).radius).toBeGreaterThan(track(dial()).radius)
  })
})
