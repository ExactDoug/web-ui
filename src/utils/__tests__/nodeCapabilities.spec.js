// @vitest-environment node
import { describe, it, expect } from 'vitest'
import {
  CAPABILITY_LABELS_SORTED,
  NODE_CAPABILITIES,
  capabilityByKey,
  findCapability,
} from '../nodeCapabilities'
import { CAPABILITY_BITS } from '../../../mocks/v1/_lib/nodeCapabilities.js'

describe('NODE_CAPABILITIES', () => {
  it('gives every capability its own single bit', () => {
    const bits = NODE_CAPABILITIES.map((c) => c.bit)
    expect(new Set(bits).size).toBe(bits.length)
    for (const bit of bits) {
      // A power of two: exactly one bit set. Math, not `&`: bits past 31 overflow JS bitwise ops.
      expect(Number.isInteger(Math.log2(bit))).toBe(true)
    }
  })

  it('has unique keys and labels', () => {
    expect(new Set(NODE_CAPABILITIES.map((c) => c.key)).size).toBe(NODE_CAPABILITIES.length)
    expect(new Set(NODE_CAPABILITIES.map((c) => c.label)).size).toBe(NODE_CAPABILITIES.length)
  })

  it('matches the bits in nxcldefs.h for capabilities the console gates views on', () => {
    expect(capabilityByKey('isSnmp').bit).toBe(0x1)
    expect(capabilityByKey('isNativeAgent').bit).toBe(0x2)
    expect(capabilityByKey('isBridge').bit).toBe(0x4)
    expect(capabilityByKey('isWifiAp').bit).toBe(0x40000000)
    expect(capabilityByKey('registeredForBackup').bit).toBe(0x200000000)
    expect(capabilityByKey('isDhcpServer').bit).toBe(0x10000000000)
  })

  it('is mirrored exactly by the mock copy', () => {
    expect(CAPABILITY_BITS).toEqual(
      Object.fromEntries(NODE_CAPABILITIES.map((c) => [c.key, c.bit])),
    )
  })
})

describe('findCapability', () => {
  it('finds a capability by its label or its document key, in any case', () => {
    expect(findCapability('DHCP Server').key).toBe('isDhcpServer')
    expect(findCapability('dhcp server').key).toBe('isDhcpServer')
    expect(findCapability('isDhcpServer').key).toBe('isDhcpServer')
    expect(findCapability('  ISDHCPSERVER ').key).toBe('isDhcpServer')
  })

  it('returns null for anything else', () => {
    expect(findCapability('DHCP')).toBeNull()
    expect(findCapability('')).toBeNull()
    expect(findCapability(null)).toBeNull()
  })
})

describe('CAPABILITY_LABELS_SORTED', () => {
  it('lists every label once, alphabetically', () => {
    expect(CAPABILITY_LABELS_SORTED).toHaveLength(NODE_CAPABILITIES.length)
    expect(CAPABILITY_LABELS_SORTED).toEqual(
      [...CAPABILITY_LABELS_SORTED].sort((a, b) => a.localeCompare(b)),
    )
  })
})
