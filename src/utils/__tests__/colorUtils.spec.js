// @vitest-environment node
import { describe, it, expect } from 'vitest'
import {
  parseColorDefinition,
  parseConfigColor,
  readableTextOn,
  toApiColor,
  toColorDefinition,
  bgrIntToHex,
  safeBgrIntToHex,
  hexToBgrInt,
} from '@/utils/colorUtils'

describe('parseConfigColor', () => {
  it('reads config colors as BGR ints (red in the low byte)', () => {
    // ColorConverter.rgbFromInt in the legacy client: RGB(v & 0xFF, v >> 8, v >> 16).
    expect(parseConfigColor('0xFF8800')).toBe('#0088ff')
    expect(parseConfigColor('0xFF0000')).toBe('#0000ff')
    expect(parseConfigColor('ff8800')).toBe('#0088ff')
    expect(parseConfigColor(0x112233)).toBe('#332211')
  })

  it('leaves a CSS value alone - those come from our own pickers', () => {
    expect(parseConfigColor('#FF8800')).toBe('#ff8800')
  })

  it('pads legacy colors written without leading zeroes', () => {
    // The legacy writer is '0x' + Integer.toHexString(int), so 0x008000 is stored as '0x8000'.
    expect(parseConfigColor('0x8000')).toBe('#008000')
    expect(parseConfigColor('0x0')).toBe('#000000')
    expect(parseConfigColor('0xFF')).toBe('#ff0000')
    expect(parseConfigColor('c000')).toBe('#00c000')
  })

  it('parses decimal integer strings', () => {
    // 16748574 == 0xFF901E == RGB(0x1E, 0x90, 0xFF) - dodgerblue.
    expect(parseConfigColor('16748574')).toBe('#1e90ff')
  })

  it('discards the alpha/high byte', () => {
    expect(parseConfigColor('0xFF00C000')).toBe('#00c000')
    expect(parseConfigColor(-1)).toBe('#ffffff')
  })

  it('returns null for auto/empty/unrecognized', () => {
    expect(parseConfigColor('auto')).toBeNull()
    expect(parseConfigColor('')).toBeNull()
    expect(parseConfigColor(null)).toBeNull()
    expect(parseConfigColor('not a color')).toBeNull()
  })
})

describe('toApiColor', () => {
  it('serializes back to the 0xBBGGRR form', () => {
    expect(toApiColor('#ff8800')).toBe('0x0088FF')
    expect(toApiColor(null)).toBeNull()
  })

  it('round-trips a color stored without leading zeroes, padded', () => {
    expect(toApiColor(parseConfigColor('0x8000'))).toBe('0x008000')
    expect(toApiColor(parseConfigColor('0xFF0000'))).toBe('0xFF0000')
  })

  it('expands the #rgb shorthand', () => {
    expect(toApiColor('#f80')).toBe('0x0088FF')
  })

  it('returns null for a value that is not a hex color', () => {
    expect(toApiColor('red')).toBeNull()
  })
})

describe('BGR int helpers', () => {
  it('converts both ways', () => {
    expect(bgrIntToHex(0x8000)).toBe('#008000')
    expect(hexToBgrInt('#ff0000')).toBe(255) // pure red -> low byte
    expect(hexToBgrInt('#40699c')).toBe(10250560) // group-box default RGB(64,105,156)
  })

  it('treats the all-ones sentinel as "use default"', () => {
    expect(safeBgrIntToHex(4294967295)).toBeNull()
    expect(safeBgrIntToHex(null)).toBeNull()
    expect(safeBgrIntToHex(0)).toBe('#000000')
  })
})

// Dashboard title and label colors, as legacy ColorConverter.parseColorDefinition / rgbToCss.
describe('color definitions', () => {
  it("reads '0x' as RGB here, unlike a BGR config int", () => {
    expect(parseColorDefinition('0x2C5AA0')).toBe('#2c5aa0')
    expect(parseConfigColor('0x2C5AA0')).toBe('#a05a2c')
  })

  it('reads #hex without the CSS shorthand, rgb() and names', () => {
    expect(parseColorDefinition('#1f4e79')).toBe('#1f4e79')
    expect(parseColorDefinition('#abc')).toBe('#000abc')
    expect(parseColorDefinition('rgb(31, 78, 121)')).toBe('#1f4e79')
    expect(parseColorDefinition('rgb(300,0,0)')).toBeNull()
    expect(parseColorDefinition('White')).toBe('white')
    expect(parseColorDefinition('')).toBeNull()
    expect(parseColorDefinition(null)).toBeNull()
  })

  it('writes #rrggbb, never the shorthand', () => {
    expect(toColorDefinition('#1F4E79')).toBe('#1f4e79')
    expect(toColorDefinition('#f80')).toBe('#ff8800')
    expect(toColorDefinition('white')).toBe('white')
    expect(toColorDefinition(null)).toBeNull()
  })
})

describe('readableTextOn', () => {
  it('puts black on a light background and white on a dark one', () => {
    expect(readableTextOn('#99c1f1')).toBe('#000000')
    expect(readableTextOn('#1f4e79')).toBe('#ffffff')
  })

  it('leaves a color it cannot measure to the theme', () => {
    expect(readableTextOn('white')).toBeNull()
    expect(readableTextOn(null)).toBeNull()
  })
})
