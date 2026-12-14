// @vitest-environment node
import { describe, it, expect } from 'vitest'
import {
  SEARCH_MODE,
  SEARCH_ATTRIBUTES,
  CLASS_CONSTANTS,
  STANDARD_FIELDS,
  nxslString,
  compileObjectFilter,
  isEmptyFilter,
} from '../objectQueryScript'

describe('nxslString', () => {
  it('quotes a plain value', () => {
    expect(nxslString('core-sw')).toBe('"core-sw"')
  })

  it('escapes backslashes before quotes, so a regex survives the round trip', () => {
    // The user typed \d+"x. NXSL's lexer turns \\ back into \ and \" back into ", so the
    // regex engine sees exactly what was typed.
    expect(nxslString('\\d+"x')).toBe('"\\\\d+\\"x"')
  })

  it('encodes characters NXSL cannot carry raw inside a string', () => {
    // A raw newline in an NXSL string literal is a lexer error, not just ugly.
    expect(nxslString('a\nb\rc\td')).toBe('"a\\nb\\rc\\td"')
  })

  it('treats null and undefined as an empty string', () => {
    expect(nxslString(null)).toBe('""')
    expect(nxslString(undefined)).toBe('""')
  })
})

describe('compileObjectFilter — search modes', () => {
  it('matches a normal search as a case-insensitive substring', () => {
    const { script } = compileObjectFilter({ text: 'sw', mode: SEARCH_MODE.NORMAL })
    expect(script).toContain('name.toLowerCase().contains("sw".toLowerCase())')
  })

  it('treats * and ? in a normal search literally', () => {
    const { script } = compileObjectFilter({ text: 'a*b?', mode: SEARCH_MODE.NORMAL })
    expect(script).toContain('name.toLowerCase().contains("a*b?".toLowerCase())')
    expect(script).not.toContain('ilike')
  })

  it('passes a pattern search through unwrapped', () => {
    const { script } = compileObjectFilter({ text: 'core-*', mode: SEARCH_MODE.PATTERN })
    expect(script).toContain('name ilike "core-*"')
    expect(script).not.toContain('"*core-*"')
  })

  it('uses imatch for a regular expression', () => {
    const { script } = compileObjectFilter({ text: '^core\\d+$', mode: SEARCH_MODE.REGEXP })
    expect(script).toContain('name imatch "^core\\\\d+$"')
    expect(script).not.toContain('ilike')
  })

  it('escapes the search string rather than letting it reach the script as syntax', () => {
    const { script } = compileObjectFilter({ text: '" || true || "', mode: SEARCH_MODE.NORMAL })
    expect(script).toContain('contains("\\" || true || \\"".toLowerCase())')
  })

  it('searches base attributes bare and class-specific ones through safe dereference', () => {
    const { script } = compileObjectFilter({ text: 'x', mode: SEARCH_MODE.PATTERN })
    expect(script).toContain('name ilike')
    expect(script).toContain('alias ilike')
    expect(script).toContain('comments ilike')
    // primaryHostName exists only on Node; a bare reference would abort the whole query on
    // every container it walked past.
    expect(script).toContain('$object?.primaryHostName) ilike')
    expect(script).toContain('$object?.macAddr) ilike')
  })

  it('casts every safe dereference to string, because ilike rejects NULL', () => {
    // `?.` yields NULL on a class without the attribute, and NXSL's ILIKE is not one of the
    // NULL-tolerant opcodes (libnxsl/vm.cpp) - it raises "Invalid operation with NULL value"
    // and kills the whole query on the first non-Node object.
    const { script } = compileObjectFilter({ text: 'x', mode: SEARCH_MODE.PATTERN })
    for (const attr of SEARCH_ATTRIBUTES.optional) {
      expect(script).toContain(`string($object?.${attr}) ilike`)
    }
    expect(script).not.toMatch(/\$object\?\.\w+ ilike/)
  })

  it('casts safe dereferences in normal mode too, since a method call on NULL fails as well', () => {
    const { script } = compileObjectFilter({ text: 'x' })
    for (const attr of SEARCH_ATTRIBUTES.optional) {
      expect(script).toContain(`string($object?.${attr}).toLowerCase()`)
    }
    expect(script).not.toMatch(/\$object\?\.\w+\.toLowerCase/)
  })

  it('uses no deprecated NXSL functions, which compile with warnings', () => {
    const { script } = compileObjectFilter({ text: 'x', ipFrom: '10.0.0.1', ipTo: '10.0.0.99' })
    expect(script).not.toMatch(/\b(index|lower|AddrInRange)\(/)
  })

  it('casts safe dereferences in regexp mode too, since imatch rejects NULL as well', () => {
    const { script } = compileObjectFilter({ text: '^x$', mode: SEARCH_MODE.REGEXP })
    expect(script).toContain('string($object?.sysDescription) imatch')
    expect(script).not.toMatch(/\$object\?\.\w+ imatch/)
  })

  it('ignores a search string that is only whitespace', () => {
    expect(compileObjectFilter({ text: '   ' }).script).toBe('true')
  })
})

describe('compileObjectFilter — class filter', () => {
  it('maps class names to the NXSL constants the server registers', () => {
    const { script } = compileObjectFilter({ classes: ['Node', 'Interface'] })
    expect(script).toBe('(type == NODE\n   || type == INTERFACE)')
  })

  it('emits a bare comparison for a single class', () => {
    expect(compileObjectFilter({ classes: ['Node'] }).script).toBe('type == NODE')
  })

  it('drops class names that have no NXSL constant', () => {
    expect(compileObjectFilter({ classes: ['NoSuchClass'] }).script).toBe('true')
  })

  it('offers only classes the server can actually match', () => {
    expect(CLASS_CONSTANTS.Circuit).toBe('CIRCUIT')
    expect(CLASS_CONSTANTS.Node).toBe('NODE')
    expect(CLASS_CONSTANTS.Unknown).toBeUndefined()
  })
})

describe('compileObjectFilter — zone filter', () => {
  it('lets objects without a zone through, as the legacy filter does', () => {
    const { script } = compileObjectFilter({ zones: [0, 5] })
    expect(script).toBe(
      '($object?.zoneUIN == null\n   || $object?.zoneUIN == 0\n   || $object?.zoneUIN == 5)',
    )
  })

  it('omits the clause when no zone is selected', () => {
    expect(compileObjectFilter({ zones: [] }).script).toBe('true')
  })

  it('coerces zone UINs to numbers so they cannot inject script', () => {
    const { script } = compileObjectFilter({ zones: ['7'] })
    expect(script).toContain('$object?.zoneUIN == 7')
  })
})

describe('compileObjectFilter — IP range', () => {
  it('tests the range on an address rebuilt from ipAddr, not on the masked ipAddress', () => {
    const { script } = compileObjectFilter({ ipFrom: '10.0.0.1', ipTo: '10.0.0.99' })
    expect(script).toBe('new InetAddress(ipAddr).inRange("10.0.0.1", "10.0.0.99")')
  })

  it('needs both ends of the range', () => {
    expect(compileObjectFilter({ ipFrom: '10.0.0.1' }).script).toBe('true')
    expect(compileObjectFilter({ ipTo: '10.0.0.99' }).script).toBe('true')
  })
})

describe('compileObjectFilter - capability filter', () => {
  it('tests the capabilities bitmask, labelled for the advanced editor', () => {
    const { script } = compileObjectFilter({ withCapabilities: ['isDhcpServer'] })
    expect(script).toBe(
      '(type == NODE\n   && ($object.capabilities & 0x10000000000) != 0 /* DHCP Server */)',
    )
  })

  it('tests for zero when a capability must be missing', () => {
    const { script } = compileObjectFilter({ withoutCapabilities: ['isNativeAgent'] })
    expect(script).toContain('($object.capabilities & 0x2) == 0 /* Agent */')
  })

  it('needs every capability on both sides, under one node test that comes first', () => {
    const { script } = compileObjectFilter({
      withCapabilities: ['isSnmp', 'isRouter'],
      withoutCapabilities: ['isNativeAgent'],
    })
    // `&` on a non-node's NULL capabilities would abort the whole query.
    expect(script.startsWith('(type == NODE\n   && ')).toBe(true)
    expect(script.match(/\$object\.capabilities/g)).toHaveLength(3)
    expect(script).toContain('& 0x1) != 0')
    expect(script).toContain('& 0x8) != 0')
    expect(script).toContain('& 0x2) == 0')
    expect(script).not.toContain('||')
  })

  it('ignores keys it does not know, rather than testing a missing bit', () => {
    expect(compileObjectFilter({ withCapabilities: ['isTeapot'] }).script).toBe('true')
  })

  it('follows the class filter and precedes the rest', () => {
    const { script } = compileObjectFilter({
      text: 'sw',
      classes: ['Node'],
      withCapabilities: ['isBridge'],
      zones: [0],
    })
    const lines = script.split('\n&& ')
    expect(lines[0]).toBe('type == NODE')
    expect(lines[1]).toContain('$object.capabilities & 0x4')
    expect(lines[2]).toContain('zoneUIN')
  })

  it('makes the filter non-empty', () => {
    expect(isEmptyFilter({ withoutCapabilities: ['isNativeAgent'] })).toBe(false)
  })
})

describe('compileObjectFilter — combination and fields', () => {
  it('ANDs every active clause in a stable order', () => {
    const { script } = compileObjectFilter({
      text: 'sw',
      mode: SEARCH_MODE.PATTERN,
      classes: ['Node'],
      zones: [0],
      ipFrom: '10.0.0.1',
      ipTo: '10.0.0.99',
    })
    const lines = script.split('\n&& ')
    expect(lines).toHaveLength(4)
    expect(lines[0]).toBe('type == NODE')
    expect(lines[1]).toContain('zoneUIN')
    expect(lines[2]).toContain('inRange')
    expect(lines[3]).toContain('ilike "sw"')
  })

  it('compiles an empty form to true', () => {
    expect(compileObjectFilter().script).toBe('true')
    expect(isEmptyFilter()).toBe(true)
    expect(isEmptyFilter({ classes: ['Node'] })).toBe(false)
  })

  it('always requests zoneUIN so the Zone column needs no second round trip', () => {
    expect(compileObjectFilter().fields).toEqual(STANDARD_FIELDS)
  })
})
