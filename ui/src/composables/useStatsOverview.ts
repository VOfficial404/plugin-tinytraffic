import {
  errorMessage,
  quiet,
  statsApi,
  type TinytrafficAggregateResult,
  type TinytrafficSiteStatus,
  type TinytrafficTimeseriesResult,
} from '@/api'
import { siteIdentity, useRealtime } from '@/composables/useRealtime'
import { encodeFilter, type Filter, type StatsRange } from '@/lib/dims'
import { computed, onMounted, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'

export function useStatsOverview(range: Ref<StatsRange | undefined>, filters: Ref<Filter[]>) {
  const status = shallowRef<TinytrafficSiteStatus>()
  const statusError = ref('')
  const statusLoading = ref(true)
  const siteKey = computed(() => siteIdentity(status.value))
  const { realtime, refreshRealtime } = useRealtime(siteKey)
  let pending: AbortController | undefined

  async function refresh() {
    pending?.abort()
    const request = new AbortController()
    pending = request
    statusLoading.value = true
    statusError.value = ''
    const previous = siteKey.value
    try {
      const { data } = await statsApi.getTinytrafficSite({ ...quiet, signal: request.signal })
      if (request.signal.aborted) return
      status.value = data
      if (previous && previous === siteKey.value) void refreshRealtime()
    } catch (error) {
      if (request.signal.aborted) return
      status.value = undefined
      statusError.value = errorMessage(error)
    } finally {
      if (!request.signal.aborted) statusLoading.value = false
    }
  }

  onMounted(refresh)
  onScopeDispose(() => pending?.abort())

  const overview = shallowRef<TinytrafficAggregateResult>()
  const series = shallowRef<TinytrafficTimeseriesResult>()
  const overviewError = ref('')
  const seriesError = ref('')
  const overviewLoading = ref(false)
  const seriesLoading = ref(false)
  // Suspend both requests during site discovery, even when the resulting key stays the same.
  const params = computed(() =>
    !statusLoading.value && siteKey.value && range.value
      ? { ...range.value, filter: filters.value.map(encodeFilter) }
      : undefined,
  )

  // Restoring a URL may recreate identical filters when only the displayed metric changed.
  watch([siteKey, () => JSON.stringify(params.value)], (_, __, onCleanup) => {
    const query = params.value
    overview.value = undefined
    series.value = undefined
    overviewError.value = ''
    seriesError.value = ''
    overviewLoading.value = seriesLoading.value = !!query
    if (!query) return
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    const options = { ...quiet, signal: controller.signal }

    async function load<T>(
      request: Promise<{ data: T }>,
      result: Ref<T | undefined>,
      error: Ref<string>,
      loading: Ref<boolean>,
    ) {
      try {
        const { data } = await request
        if (!controller.signal.aborted) result.value = data
      } catch (e) {
        if (!controller.signal.aborted) error.value = errorMessage(e)
      } finally {
        if (!controller.signal.aborted) loading.value = false
      }
    }

    void load(
      statsApi.getTinytrafficAggregate(query, options),
      overview,
      overviewError,
      overviewLoading,
    )
    void load(statsApi.getTinytrafficTimeseries(query, options), series, seriesError, seriesLoading)
  })

  return {
    status,
    statusError,
    statusLoading,
    siteKey,
    realtime,
    refresh,
    overview,
    overviewError,
    overviewLoading,
    series,
    seriesError,
    seriesLoading,
  }
}
