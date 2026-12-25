import { DEFAULT_PERIOD, encodeFilter, type Filter } from '@/lib/dims'
import { readStatsQuery, statsRange, toggle } from '@/lib/query'
import { computed, reactive, toRefs, watch } from 'vue'
import { useRoute, useRouter, type LocationQuery } from 'vue-router'

function queryKey(query: LocationQuery) {
  return JSON.stringify([query.period, query.from, query.to, [query.f].flat(), query.metric])
}

export function useStatsQuery() {
  const route = useRoute()
  const router = useRouter()
  const state = reactive(readStatsQuery(route.query))
  const { period, from, to, metricKey, filters, warning } = toRefs(state)
  const range = computed(() => statsRange(period.value, from.value, to.value))

  const query = computed<LocationQuery>(() => ({
    ...(period.value === DEFAULT_PERIOD ? {} : { period: period.value }),
    ...(period.value === 'custom' ? { from: from.value, to: to.value } : {}),
    ...(filters.value.length ? { f: filters.value.map(encodeFilter) } : {}),
    ...(metricKey.value === 'visitors' ? {} : { metric: metricKey.value }),
  }))

  watch(
    () => queryKey(route.query),
    (key) => {
      if (key !== queryKey(query.value)) Object.assign(state, readStatsQuery(route.query))
    },
  )
  watch(
    query,
    (next) => {
      if (queryKey(next) === queryKey(route.query)) return
      const other = { ...route.query }
      for (const key of ['period', 'from', 'to', 'f', 'metric']) delete other[key]
      void router.replace({ query: { ...other, ...next }, hash: route.hash })
    },
    { immediate: true },
  )

  function toggleFilter(filter: Filter) {
    Object.assign(state, toggle(filters.value, filter))
  }

  function clearFilters() {
    filters.value = []
    warning.value = ''
  }

  return { period, from, to, metricKey, filters, warning, range, toggleFilter, clearFilters }
}
