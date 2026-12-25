import { errorMessage, quiet, statsApi, type TinytrafficBreakdownResult } from '@/api'
import { encodeFilter, type Filter, type PanelDef, type StatsRange } from '@/lib/dims'
import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'

export interface BreakdownProps {
  panel: PanelDef
  range: StatsRange
  filters: Filter[]
  siteKey?: string
  suspended?: boolean
}

export function useBreakdown(props: BreakdownProps) {
  const target = ref<HTMLElement>()
  const visible = ref(typeof IntersectionObserver !== 'function')
  let observer: IntersectionObserver | undefined
  onMounted(() => {
    if (visible.value || !target.value) return
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) visible.value = entry.isIntersecting
    })
    observer.observe(target.value)
  })
  onScopeDispose(() => observer?.disconnect())

  const dim = ref(props.panel.dims[0]!)
  const result = shallowRef<TinytrafficBreakdownResult>()
  const error = ref('')
  const loading = ref(false)
  const params = computed(() => ({
    dimension: dim.value,
    limit: 10,
    ...props.range,
    filter: props.filters.map(encodeFilter),
  }))
  // Keep at most one result per tab, scoped to this mounted panel and the current query.
  const recent = new Map<string, { data: TinytrafficBreakdownResult; until: number }>()
  const scope = computed(() =>
    props.suspended ? undefined : JSON.stringify([props.siteKey, props.range, props.filters]),
  )
  watch(scope, () => recent.clear(), { flush: 'sync' })
  const key = computed(() => (scope.value ? `${dim.value}:${scope.value}` : undefined))
  let loaded: string | undefined

  watch(
    [key, visible],
    async ([current, inView], _, onCleanup) => {
      if (current && current === loaded) return
      loaded = undefined
      result.value = undefined
      error.value = ''
      loading.value = false
      if (!current || !inView) return
      const cached = recent.get(current)
      if (cached && Date.now() < cached.until) {
        loaded = current
        result.value = cached.data
        return
      }
      const controller = new AbortController()
      onCleanup(() => controller.abort())
      loading.value = true
      try {
        const { data } = await statsApi.getTinytrafficBreakdown(params.value, {
          ...quiet,
          signal: controller.signal,
        })
        if (controller.signal.aborted || key.value !== current) return
        recent.set(current, { data, until: Date.now() + 10_000 })
        loaded = current
        result.value = data
      } catch (e) {
        if (!controller.signal.aborted) error.value = errorMessage(e)
      } finally {
        if (!controller.signal.aborted) loading.value = false
      }
    },
    { immediate: true },
  )

  function canSelect(filter: Filter) {
    return (
      !loading.value && loaded !== undefined && loaded === key.value && filter.dim === dim.value
    )
  }

  return { target, dim, result, loading, error, canSelect }
}
