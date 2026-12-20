import { readFileSync } from 'node:fs'

const HOUR = 3_600_000

/**
 * A history fixture moved in time so its newest row is the last whole hour: charts pin their
 * axis to the window they read, and fixed dates fall outside it.
 *
 * @param {URL} file the fixture, `{ values: [{ timestamp, value }] }`
 */
export function recentHistory(file) {
  const fixture = JSON.parse(readFileSync(file, 'utf-8'))
  const times = fixture.values.map((row) => Date.parse(row.timestamp))
  const newest = Math.max(...times)
  return () => {
    const shift = Math.floor(Date.now() / HOUR) * HOUR - newest
    return {
      ...fixture,
      values: fixture.values.map((row, i) => ({
        ...row,
        timestamp: new Date(times[i] + shift).toISOString().replace('.000Z', 'Z'),
      })),
    }
  }
}
