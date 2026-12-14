import { describe, it, expect } from 'vitest'
import { adaptDciValue } from '@/api/objectAdapters'
import { lastValueRow, overviewDciValues } from '@/utils/dciOverview'

// As GET .../current-values sends them (ilo-esx1 on test-netxms), before adaptation.
function raw(overrides = {}) {
  return adaptDciValue({
    id: 1,
    description: 'HP iLO - Power - Consumption',
    flags: 0x800,
    type: 'item',
    dataType: 'int32',
    status: 'active',
    value: '79',
    unitName: 'W',
    multiplier: 0,
    noValue: false,
    errorCount: 0,
    lastCollectionError: 'SUCCESS',
    hasActiveThreshold: false,
    thresholdDisableEndTime: 0,
    timestamp: '2026-12-14T14:44:46.857Z',
    ...overrides,
  })
}

describe('overviewDciValues', () => {
  it('keeps the active single values marked for the overview, by description', () => {
    const values = [
      raw({ id: 1, description: 'b serial' }),
      raw({ id: 2, description: 'A product' }),
      raw({ id: 3, description: 'not marked', flags: 0x8 }),
      raw({ id: 4, description: 'disabled', status: 'disabled' }),
      raw({ id: 5, description: 'unsupported', status: 'unsupported' }),
      raw({ id: 6, description: 'table', type: 'table' }),
      raw({ id: 7, description: 'never collected', noValue: true }),
    ]
    expect(overviewDciValues(values).map((dci) => dci.id)).toEqual([2, 1])
  })

  it('takes nothing from a missing list', () => {
    expect(overviewDciValues(undefined)).toEqual([])
  })
})

describe('lastValueRow', () => {
  it('formats the value with its unit and names the collection time in the tooltip', () => {
    const row = lastValueRow(raw())
    // The formatter joins number and unit with a no-break space.
    expect(row.text).toMatch(/^79\sW$/)
    expect(row.error).toBeNull()
    expect(row.severity).toBeNull()
    expect(row.tooltip.split('\n')[0]).toBe(row.text)
    expect(row.tooltip.split('\n')[1]).toMatch(/^Collected /)
  })

  it('shows an empty string as a muted dash', () => {
    const row = lastValueRow(raw({ dataType: 'string', unitName: '', value: '' }))
    expect(row.text).toBe('-')
    expect(row.empty).toBe(true)
  })

  it('shows a mapped value and keeps the raw one in the tooltip', () => {
    const row = lastValueRow(raw({ unitName: '', value: '1' }), 'Running')
    expect(row.text).toBe('Running')
    expect(row.tooltip.split('\n')[0]).toBe('Running (raw value: 1)')
  })

  it('replaces the value with the collection error and keeps the last value in the tooltip', () => {
    const row = lastValueRow(raw({ errorCount: 3, lastCollectionError: 'COMM_ERROR' }))
    expect(row.text).toBe('<< COMM ERROR >>')
    expect(row.error).toEqual({ text: '<< COMM ERROR >>', severity: 'error' })
    expect(row.empty).toBe(false)
    const [reason, last] = row.tooltip.split('\n')
    expect(reason).toBe('<< COMM ERROR >> - 3 collection errors')
    expect(last).toMatch(/^Last value: 79\sW$/)
  })

  it('carries a fired threshold severity and its message', () => {
    const row = lastValueRow(
      raw({
        hasActiveThreshold: true,
        threshold: {
          currentSeverity: 'major',
          function: 'last',
          condition: '>',
          value: '70',
          lastEventMessage: 'Power above 70 W',
        },
      }),
    )
    expect(row.severity).toBe(3)
    expect(row.tooltip).toContain('\nPower above 70 W')
    expect(row.tooltip).toMatch(/\nThreshold: .*70/)
  })

  it('leaves out the collection time of a never-collected value', () => {
    const row = lastValueRow(raw({ timestamp: '1970-01-01T00:00:00.000Z' }))
    expect(row.tooltip).toBe(row.text)
  })
})
