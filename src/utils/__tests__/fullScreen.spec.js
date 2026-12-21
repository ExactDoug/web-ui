import { describe, it, expect } from 'vitest'
import { canBeFullScreen, fullScreenTarget, isFullScreenRoute, keepFullScreen } from '@/utils/fullScreen'

const mapRoute = (mapId, query = {}) => ({
  name: 'network-maps',
  path: `/network-maps/${mapId}`,
  params: { mapId },
  query,
  meta: { fullScreen: true },
})
const FULL = { fullscreen: '1' }

describe('full-screen routes', () => {
  it('needs a route that allows it and an open item', () => {
    expect(canBeFullScreen(mapRoute('5'))).toBe(true)
    expect(canBeFullScreen(mapRoute(''))).toBe(false)
    expect(canBeFullScreen({ ...mapRoute('5'), meta: {} })).toBe(false)
    expect(isFullScreenRoute(mapRoute('5', FULL))).toBe(true)
    expect(isFullScreenRoute(mapRoute('5'))).toBe(false)
  })

  it('switches the view on and off and keeps the rest of the query', () => {
    const on = fullScreenTarget(mapRoute('5', { context: '9' }), true)
    expect(on).toEqual({
      name: 'network-maps',
      params: { mapId: '5' },
      query: { context: '9', fullscreen: '1' },
    })
    expect(fullScreenTarget(mapRoute('5', on.query), false).query).toEqual({ context: '9' })
  })

  it('stays on for a drill-down to another map, and only then', () => {
    const from = mapRoute('5', FULL)
    expect(keepFullScreen(mapRoute('6'), from).query).toEqual(FULL)
    expect(keepFullScreen(mapRoute('6', FULL), from)).toBeUndefined()
    expect(keepFullScreen(mapRoute('5'), from)).toBeUndefined()
    expect(keepFullScreen(mapRoute(''), from)).toBeUndefined()
    expect(keepFullScreen(mapRoute('6'), mapRoute('5'))).toBeUndefined()
  })
})
