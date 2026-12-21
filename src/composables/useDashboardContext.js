import { computed, inject, provide, toValue } from 'vue'
import { isDemoDashboardId } from '@/api/demoDashboardStorage'
import { resolveContextObjectId } from '@/utils/dashboardContext'

const DASHBOARD_CONTEXT_KEY = Symbol('dashboard-context')

/** What a widget sees outside any dashboard, or in a dashboard shown on its own. */
const NO_CONTEXT = Object.freeze({
  dashboardId: computed(() => null),
  contextObjectId: computed(() => null),
  contentSizedRows: computed(() => false),
})

/**
 * @returns {{ dashboardId: import('vue').ComputedRef<number|null>,
 *   contextObjectId: import('vue').ComputedRef<number|null>,
 *   contentSizedRows: import('vue').ComputedRef<boolean>}} `contentSizedRows`: the rows take
 *   their elements' preferred heights (a scrollable board in view mode)
 */
export function useDashboardContext() {
  return inject(DASHBOARD_CONTEXT_KEY, NO_CONTEXT)
}

/**
 * The dashboard a widget reads objects and values through (delegated read), as the legacy client
 * does; 0 outside a dashboard and on a demo dashboard, which the server does not have.
 *
 * @returns {import('vue').ComputedRef<number>}
 */
export function useDashboardDelegate() {
  const { dashboardId } = useDashboardContext()
  return computed(() => (isDemoDashboardId(dashboardId.value) ? 0 : (dashboardId.value ?? 0)))
}

/**
 * @param {object} source
 * @param {import('vue').MaybeRefOrGetter<number|null>} source.dashboardId
 * @param {import('vue').MaybeRefOrGetter<number|null>} source.contextObjectId
 * @param {import('vue').MaybeRefOrGetter<boolean>} [source.contentSizedRows]
 */
export function provideDashboardContext({ dashboardId, contextObjectId, contentSizedRows }) {
  const context = {
    dashboardId: computed(() => toValue(dashboardId) ?? null),
    contextObjectId: computed(() => Number(toValue(contextObjectId)) || null),
    contentSizedRows: computed(() => toValue(contentSizedRows) === true),
  }
  provide(DASHBOARD_CONTEXT_KEY, context)
  return context
}

/**
 * Resolves the context sentinel against the nearest dashboard.
 *
 * @param {import('vue').MaybeRefOrGetter<unknown>} objectId
 * @returns {import('vue').ComputedRef<number>}
 */
export function useEffectiveObjectId(objectId) {
  const { contextObjectId } = useDashboardContext()
  return computed(() => resolveContextObjectId(toValue(objectId), contextObjectId.value))
}
