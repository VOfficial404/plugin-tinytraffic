import { quiet, statsApi, type TinytrafficSiteStatus } from '@/api'
import { onMounted, onUnmounted, ref, watch, type ComputedRef } from 'vue'

export function siteIdentity(status?: TinytrafficSiteStatus) {
  if (!status?.configured) return undefined
  return JSON.stringify([status.endpoint, status.domain, status.site?.id, status.site?.domain])
}

/** Run one request at a time while the page is visible and the source is configured. */
export function useVisiblePolling(
  key: ComputedRef<string | undefined>,
  interval: number,
  request: (signal: AbortSignal, site: string) => Promise<void>,
) {
  const visible = ref(false)
  function syncVisibility() {
    visible.value = !document.hidden
  }

  let pending: Promise<void> | undefined
  let controller: AbortController | undefined
  function refresh(): Promise<void> {
    if (!visible.value || key.value === undefined) return Promise.resolve()
    if (pending) return pending

    const current = new AbortController()
    controller = current
    pending = request(current.signal, key.value).finally(() => {
      if (controller === current) {
        pending = undefined
        controller = undefined
      }
    })
    return pending
  }

  watch(
    [visible, key],
    ([active, site], _, onCleanup) => {
      if (!active || site === undefined) return
      void refresh()
      const timer = window.setInterval(refresh, interval)
      onCleanup(() => {
        window.clearInterval(timer)
        controller?.abort()
        controller = undefined
        pending = undefined
      })
    },
    { flush: 'sync' },
  )

  onMounted(() => {
    document.addEventListener('visibilitychange', syncVisibility)
    syncVisibility()
  })
  onUnmounted(() => {
    visible.value = false
    document.removeEventListener('visibilitychange', syncVisibility)
  })
  return refresh
}

// Only share in-flight requests. Each mounted consumer owns its own display state.
interface LiveRequest {
  controller: AbortController
  result: Promise<number | undefined>
  subscribers: Set<AbortSignal>
}

const requests = new Map<string, LiveRequest>()

async function visitorsFor(key: string, signal: AbortSignal) {
  let request = requests.get(key)
  if (!request) {
    const controller = new AbortController()
    const result = statsApi
      .getTinytrafficRealtime({ ...quiet, signal: controller.signal })
      .then(({ data }) => (Number.isFinite(data.visitors) ? data.visitors : undefined))
      .finally(() => {
        if (requests.get(key)?.controller === controller) requests.delete(key)
      })
    request = { controller, result, subscribers: new Set() }
    requests.set(key, request)
  }

  const { subscribers, controller, result } = request
  subscribers.add(signal)
  const unsubscribe = () => {
    subscribers.delete(signal)
    if (!subscribers.size && requests.get(key) === request) {
      requests.delete(key)
      controller.abort()
    }
  }
  signal.addEventListener('abort', unsubscribe, { once: true })
  try {
    return await result
  } finally {
    signal.removeEventListener('abort', unsubscribe)
    subscribers.delete(signal)
  }
}

export function useRealtime(siteKey: ComputedRef<string | undefined>) {
  const realtime = ref<number>()
  watch(siteKey, () => (realtime.value = undefined), { flush: 'sync' })

  const refreshRealtime = useVisiblePolling(siteKey, 30_000, async (signal, site) => {
    try {
      const visitors = await visitorsFor(site, signal)
      if (!signal.aborted) realtime.value = visitors
    } catch {
      if (!signal.aborted) realtime.value = undefined
    }
  })
  return { realtime, refreshRealtime }
}
