import { computed, toValue } from 'vue'
import { useQueries, useQuery } from '@tanstack/vue-query'
import * as objectsApi from '@/api/objectsApi'
import * as trafficApi from '@/api/trafficApi'
import { adaptDciCurrentValues } from '@/api/objectAdapters'
import { tableRecords, toNumber } from '@/utils/trafficDisplay'
import { VOLATILE_TIER } from './config'

export const trafficKeys = {
  table: (objectId, origin, name) => ['traffic', 'table', objectId, origin, name],
  metrics: (objectId, names) => ['traffic', 'metrics', objectId, names],
  activeHosts: (pointId) => ['traffic', 'active-hosts', pointId],
  hostPeers: (pointId, hostKey) => ['traffic', 'host-peers', pointId, hostKey],
  history: (objectId, instance, series, rangeSeconds, analyzer) => [
    'traffic',
    'history',
    objectId,
    instance,
    series,
    rangeSeconds,
    analyzer,
  ],
}

/** Analyzer and DCI failures are shown inline and retried with the next refresh. */
const TRAFFIC_OPTIONS = { ...VOLATILE_TIER, retry: false }

/**
 * Table read live from the traffic analyzer, as `tableRecords` rows.
 *
 * @param {import('vue').MaybeRefOrGetter<number|null>} objectId
 * @param {import('vue').MaybeRefOrGetter<string|null>} name - null disables the query
 * @param {object} [options]
 * @param {import('vue').MaybeRefOrGetter<boolean>} [options.enabled]
 * @param {string} [options.origin] - data origin, the traffic analyzer by default
 * @param {import('vue').MaybeRefOrGetter<number|false>} [options.refetchInterval] - ms
 */
export function useTrafficTable(objectId, name, options = {}) {
  const origin = options.origin ?? trafficApi.TRAFFIC_ORIGIN
  return useQuery({
    queryKey: computed(() => trafficKeys.table(toValue(objectId), origin, toValue(name))),
    queryFn: () => trafficApi.queryTrafficTable(toValue(objectId), toValue(name), origin),
    select: (response) => tableRecords(response?.table),
    enabled: computed(
      () => !!toValue(objectId) && !!toValue(name) && toValue(options.enabled) !== false,
    ),
    ...TRAFFIC_OPTIONS,
    ...(options.refetchInterval !== undefined
      ? { refetchInterval: computed(() => toValue(options.refetchInterval)) }
      : {}),
  })
}

/**
 * Current values of several analyzer metrics; a metric the analyzer cannot serve is null.
 *
 * @param {import('vue').MaybeRefOrGetter<number|null>} objectId
 * @param {import('vue').MaybeRefOrGetter<string[]>} names
 * @param {{ enabled?: import('vue').MaybeRefOrGetter<boolean> }} [options]
 * @returns the query; `data` maps each name to its value (string) or null
 */
export function useTrafficMetrics(objectId, names, options = {}) {
  return useQuery({
    queryKey: computed(() => trafficKeys.metrics(toValue(objectId), toValue(names))),
    queryFn: async () => {
      const list = toValue(names)
      const results = await Promise.allSettled(
        list.map((name) => trafficApi.queryTrafficMetric(toValue(objectId), name)),
      )
      return Object.fromEntries(
        list.map((name, i) => [
          name,
          results[i].status === 'fulfilled' ? (results[i].value?.value ?? null) : null,
        ]),
      )
    },
    enabled: computed(
      () =>
        !!toValue(objectId) && toValue(names)?.length > 0 && toValue(options.enabled) !== false,
    ),
    ...TRAFFIC_OPTIONS,
  })
}

/**
 * @param {import('vue').MaybeRefOrGetter<number|null>} pointId
 */
export function useActiveHosts(pointId) {
  return useQuery({
    queryKey: computed(() => trafficKeys.activeHosts(toValue(pointId))),
    queryFn: () => trafficApi.getActiveHosts(toValue(pointId)),
    select: (response) => tableRecords(response?.table),
    enabled: computed(() => !!toValue(pointId)),
    ...TRAFFIC_OPTIONS,
  })
}

/**
 * Peers of several hosts of one observation point. A host that drops out of the analyzer's
 * active list keeps its last peers.
 *
 * @param {import('vue').MaybeRefOrGetter<number|null>} pointId
 * @param {import('vue').MaybeRefOrGetter<string[]>} hostKeys
 * @param {{ refetchInterval?: number }} [options]
 * @returns {{ peerRows: import('vue').ComputedRef<Map<string, object[]>>,
 *   isFetching: import('vue').ComputedRef<boolean>, refetch: () => void }}
 */
export function useHostPeers(pointId, hostKeys, options = {}) {
  const results = useQueries({
    queries: computed(() =>
      (toValue(hostKeys) ?? []).map((hostKey) => ({
        queryKey: trafficKeys.hostPeers(toValue(pointId), hostKey),
        queryFn: () => trafficApi.getHostPeers(toValue(pointId), hostKey),
        select: (response) => tableRecords(response?.table).rows,
        enabled: !!toValue(pointId),
        ...TRAFFIC_OPTIONS,
        ...(options.refetchInterval ? { refetchInterval: options.refetchInterval } : {}),
      })),
    ),
  })
  const peerRows = computed(() => {
    const map = new Map()
    ;(toValue(hostKeys) ?? []).forEach((key, i) => {
      const data = results.value[i]?.data
      if (data) map.set(key, data)
    })
    return map
  })
  return {
    peerRows,
    isFetching: computed(() => results.value.some((r) => r.isFetching)),
    refetch: () => results.value.forEach((r) => r.refetch()),
  }
}

/**
 * One line of the throughput history. Read from the analyzer's timeseries (`metric`) when it
 * keeps them, otherwise from a DCI of the object: an item DCI named `dciName`, or the
 * BYTES_SENT + BYTES_RCVD counters of row `tableInstance` of a table DCI whose name starts with
 * `tableDciPrefix`, as a rate.
 *
 * @typedef {object} TrafficHistorySeries
 * @property {string} label
 * @property {string} metric
 * @property {string} [dciName]
 * @property {string} [tableDciPrefix]
 * @property {string} [tableInstance]
 */

const HISTORY_POINTS = 300

/**
 * @param {import('vue').MaybeRefOrGetter<number|null>} objectId
 * @param {object} options
 * @param {import('vue').MaybeRefOrGetter<string|null>} [options.instance] - node record
 *   `<point id>:<host key>`
 * @param {import('vue').MaybeRefOrGetter<TrafficHistorySeries[]>} options.series
 * @param {import('vue').MaybeRefOrGetter<number>} options.rangeSeconds
 * @param {import('vue').MaybeRefOrGetter<boolean>} options.analyzerHistory - the observer
 *   keeps timeseries
 * @param {import('vue').MaybeRefOrGetter<boolean>} [options.enabled]
 * @returns the query; `data` is `{ from, to, source, series: [{ label, points }] }`, times in
 *   ms, `source` 'analyzer', 'dci', 'both' or null when nothing has history
 */
export function useTrafficHistory(objectId, options) {
  return useQuery({
    queryKey: computed(() =>
      trafficKeys.history(
        toValue(objectId),
        toValue(options.instance) ?? null,
        toValue(options.series),
        toValue(options.rangeSeconds),
        !!toValue(options.analyzerHistory),
      ),
    ),
    queryFn: () =>
      readHistory(toValue(objectId), {
        instance: toValue(options.instance) ?? null,
        series: toValue(options.series),
        rangeSeconds: toValue(options.rangeSeconds),
        analyzerHistory: !!toValue(options.analyzerHistory),
      }),
    enabled: computed(
      () =>
        !!toValue(objectId) &&
        toValue(options.series)?.length > 0 &&
        toValue(options.enabled) !== false,
    ),
    placeholderData: (previous) => previous,
    ...TRAFFIC_OPTIONS,
  })
}

async function readHistory(objectId, { instance, series, rangeSeconds, analyzerHistory }) {
  const to = Math.floor(Date.now() / 1000)
  const from = to - rangeSeconds
  let dciList = null
  let fromAnalyzer = false
  let fromDci = false
  const result = []
  for (const s of series) {
    let points = null
    if (analyzerHistory) {
      points = await analyzerPoints(objectId, instance, s.metric, from, to)
      if (points) fromAnalyzer = true
    }
    if (!points && (s.dciName || s.tableDciPrefix)) {
      dciList ??= await objectsApi
        .getDciCurrentValues(objectId, { priority: 'background' })
        .then((raw) => adaptDciCurrentValues(raw)?.values ?? [])
        .catch(() => [])
      points = await dciPoints(objectId, dciList, s, from, to)
      if (points) fromDci = true
    }
    if (points) result.push({ label: s.label, points })
  }
  return {
    from: from * 1000,
    to: to * 1000,
    source: fromAnalyzer ? (fromDci ? 'both' : 'analyzer') : fromDci ? 'dci' : null,
    series: result,
  }
}

async function analyzerPoints(objectId, instance, metric, from, to) {
  try {
    const response = await trafficApi.getTrafficTimeseries(objectId, {
      metric,
      instance,
      timeFrom: from,
      timeTo: to,
      maxDataPoints: HISTORY_POINTS,
    })
    const points = (response?.values ?? [])
      .map((v) => [Date.parse(v.timestamp), toNumber(v.value)])
      .filter(([t, v]) => Number.isFinite(t) && v != null)
    return points.length ? points : null
  } catch {
    return null
  }
}

function historyPoints(response) {
  return (response?.values ?? [])
    .map((v) => [Date.parse(v.timestamp), toNumber(v.value)])
    .filter(([t, v]) => Number.isFinite(t) && v != null)
    .sort((a, b) => a[0] - b[0])
}

async function dciPoints(objectId, dciList, s, from, to) {
  const ownDcis = dciList.filter((d) => d.origin === trafficApi.TRAFFIC_ORIGIN)
  try {
    if (s.dciName) {
      const dci = ownDcis.find((d) => !d.isTable && d.name === s.dciName)
      if (!dci) return null
      const response = await objectsApi.getDciHistory(objectId, dci.id, {
        timeFrom: from,
        timeTo: to,
      })
      const points = historyPoints(response)
      return points.length ? points : null
    }
    const dci = ownDcis.find((d) => d.isTable && d.name.startsWith(s.tableDciPrefix))
    if (!dci) return null
    const [sent, received] = await Promise.all(
      ['BYTES_SENT', 'BYTES_RCVD'].map((column) =>
        objectsApi.getDciHistory(objectId, dci.id, {
          timeFrom: from,
          timeTo: to,
          column,
          instance: s.tableInstance,
        }),
      ),
    )
    return counterRate(historyPoints(sent), historyPoints(received))
  } catch {
    return null
  }
}

/**
 * Bits per second between consecutive samples of two byte counters; a counter reset leaves a
 * gap.
 *
 * @param {Array<[number, number]>} sent - ascending [ms, bytes]
 * @param {Array<[number, number]>} received
 * @returns {Array<[number, number]>|null}
 */
export function counterRate(sent, received) {
  const count = Math.min(sent.length, received.length)
  const points = []
  for (let i = 1; i < count; i++) {
    const current = sent[i][1] + received[i][1]
    const previous = sent[i - 1][1] + received[i - 1][1]
    const interval = sent[i][0] - sent[i - 1][0]
    if (current < previous || interval <= 0) continue
    points.push([sent[i][0], ((current - previous) * 8000) / interval])
  }
  return points.length ? points : null
}
