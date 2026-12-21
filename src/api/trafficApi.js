import { get } from './client'

/** Data origin of metrics and tables a traffic analyzer serves. */
export const TRAFFIC_ORIGIN = 'trafficobserver'

// The server answers 502 when the traffic analyzer behind the observer fails; that is not an
// outage of the server itself.
const OPTIONS = { suppressUnavailable: true, priority: 'background' }

/**
 * Table read live from the traffic analyzer (`L7Breakdown`, `TopTalkers`, `Conversations(500)`,
 * `Host.Peers(<point id>:<host key>)` on a node).
 *
 * @param {number} objectId - observation point or node
 * @param {string} name
 * @param {string} [origin]
 * @returns {Promise<{ table: object|null }>}
 */
export function queryTrafficTable(objectId, name, origin = TRAFFIC_ORIGIN) {
  const qs = new URLSearchParams({ origin, name })
  return get(`/v1/objects/${objectId}/data-collection/query-table?${qs}`, OPTIONS)
}

/**
 * @param {number} objectId - observation point, observer or node
 * @param {string} name
 * @returns {Promise<{ value: string }>}
 */
export function queryTrafficMetric(objectId, name) {
  const qs = new URLSearchParams({ origin: TRAFFIC_ORIGIN, name })
  return get(`/v1/objects/${objectId}/data-collection/query-metric?${qs}`, OPTIONS)
}

/**
 * @param {number} pointId
 * @returns {Promise<{ table: object }>}
 */
export function getActiveHosts(pointId) {
  return get(`/v1/objects/${pointId}/traffic/active-hosts`, OPTIONS)
}

/**
 * Peers of one host as the traffic analyzer sees it on the observation point.
 *
 * @param {number} pointId
 * @param {string} hostKey
 * @returns {Promise<{ table: object }>}
 */
export function getHostPeers(pointId, hostKey) {
  const qs = new URLSearchParams({ host: hostKey })
  return get(`/v1/objects/${pointId}/traffic/peers?${qs}`, OPTIONS)
}

/**
 * Historical timeseries kept by the traffic analyzer.
 *
 * @param {number} objectId - observation point, or node with `instance` `<point id>:<host key>`
 * @param {{ metric: string, instance?: string|null, timeFrom: number, timeTo: number,
 *   maxDataPoints?: number }} params - times in Unix seconds
 * @returns {Promise<{ timeFrom: string, timeTo: string,
 *   values: Array<{ timestamp: string, value: number }> }>}
 */
export function getTrafficTimeseries(objectId, params) {
  const qs = new URLSearchParams({
    metric: params.metric,
    timeFrom: String(params.timeFrom),
    timeTo: String(params.timeTo),
  })
  if (params.instance) qs.set('instance', params.instance)
  if (params.maxDataPoints) qs.set('maxDataPoints', String(params.maxDataPoints))
  return get(`/v1/objects/${objectId}/traffic/timeseries?${qs}`, OPTIONS)
}
