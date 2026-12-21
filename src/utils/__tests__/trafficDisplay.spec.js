import { describe, it, expect } from 'vitest'
import {
  breakdownItems,
  formatBps,
  formatBytes,
  parseHostInstance,
  samplingRateLabel,
  tableRecords,
} from '@/utils/trafficDisplay'
import { counterRate } from '@/queries/useTrafficQueries'

const table = {
  columns: [
    { name: 'APPLICATION', displayName: 'Application', dataType: 'string', instanceColumn: true },
    { name: 'BYTES_SENT', displayName: 'Bytes sent', dataType: 'uint64', instanceColumn: false },
    { name: 'BREED', displayName: '', dataType: 'string', instanceColumn: false },
  ],
  data: [
    { values: [{ value: 'DNS' }, { value: '9578' }, { value: 'Acceptable' }] },
    { values: [{ value: 'DNS' }, { value: '' }, { value: null }] },
  ],
}

describe('tableRecords', () => {
  it('keys rows by column name and reads numeric columns as numbers', () => {
    const { columns, rows } = tableRecords(table)
    expect(columns.map((c) => [c.name, c.label, c.numeric, c.instance])).toEqual([
      ['APPLICATION', 'Application', false, true],
      ['BYTES_SENT', 'Bytes sent', true, false],
      ['BREED', 'BREED', false, false],
    ])
    expect(rows[0]).toMatchObject({ APPLICATION: 'DNS', BYTES_SENT: 9578, BREED: 'Acceptable' })
    expect(rows[1].BYTES_SENT).toBeNull()
  })

  it('gives rows with the same instance distinct ids', () => {
    const { rows } = tableRecords(table)
    expect(rows[0].id).not.toBe(rows[1].id)
  })

  it('reads a missing table as empty', () => {
    expect(tableRecords(null)).toEqual({ columns: [], rows: [] })
  })
})

describe('breakdownItems', () => {
  const rows = [
    { APP: 'a', S: 10, R: 5 },
    { APP: 'b', S: 1, R: 0 },
    { APP: 'c', S: 0, R: 0 },
    { APP: 'd', S: 20, R: null },
    { APP: 'e', S: 2, R: 2 },
  ]

  it('sorts by volume and drops rows without traffic', () => {
    expect(breakdownItems(rows, 'APP', ['S', 'R'], 10).map((i) => i.label)).toEqual([
      'd',
      'a',
      'e',
      'b',
    ])
  })

  it('sums the smallest entries into Rest', () => {
    expect(breakdownItems(rows, 'APP', ['S', 'R'], 3)).toEqual([
      { label: 'd', value: 20 },
      { label: 'a', value: 15 },
      { label: 'Rest', value: 5, rest: true },
    ])
  })
})

describe('formatting', () => {
  it('uses decimal multipliers', () => {
    expect(formatBytes(999)).toBe('999 B')
    expect(formatBytes('66281576')).toBe('66.3 MB')
    expect(formatBps(10534.9)).toBe('10.5 Kbps')
    expect(formatBps(null)).toBe('—')
  })

  it('labels sampling rates', () => {
    expect(samplingRateLabel(0)).toBe('')
    expect(samplingRateLabel(1)).toBe('unsampled')
    expect(samplingRateLabel(100)).toBe('1:100')
  })
})

describe('parseHostInstance', () => {
  it('splits at the first colon, so IPv6 host keys stay whole', () => {
    expect(parseHostInstance('222:10.5.5.100@0')).toEqual({ pointId: 222, hostKey: '10.5.5.100@0' })
    expect(parseHostInstance('7:fe80::1@3')).toEqual({ pointId: 7, hostKey: 'fe80::1@3' })
  })

  it('rejects instances without a point', () => {
    expect(parseHostInstance('10.5.5.100')).toBeNull()
    expect(parseHostInstance(':x')).toBeNull()
    expect(parseHostInstance(null)).toBeNull()
  })
})

describe('counterRate', () => {
  it('turns byte counters into bits per second and skips resets', () => {
    const sent = [
      [0, 100],
      [1000, 200],
      [2000, 50],
      [3000, 150],
    ]
    const received = [
      [0, 0],
      [1000, 0],
      [2000, 0],
      [3000, 0],
    ]
    expect(counterRate(sent, received)).toEqual([
      [1000, 800],
      [3000, 800],
    ])
  })

  it('needs two samples', () => {
    expect(counterRate([[0, 1]], [[0, 1]])).toBeNull()
  })
})
