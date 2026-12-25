import StatsWidget from '@/components/StatsWidget.vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { useRealtime } from '../useRealtime'

type Request = (options: { signal: AbortSignal }) => Promise<unknown>
const api = vi.hoisted(() => ({
  getTinytrafficRealtime: vi.fn<Request>(),
  getTinytrafficSite: vi.fn<Request>(),
}))
vi.mock('@/api', () => ({ quiet: { mute: true }, statsApi: api, errorMessage: () => '失败' }))

let hidden = false
function setHidden(value: boolean) {
  hidden = value
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  hidden = false
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.resetAllMocks()
  vi.useRealTimers()
})

function mountRealtime(initial?: string) {
  const key = ref(initial)
  let state!: ReturnType<typeof useRealtime>
  const wrapper = mount({
    setup() {
      state = useRealtime(computed(() => key.value))
      return () => null
    },
  })
  return { key, wrapper, state }
}

it('deduplicates concurrent refreshes and rejects late results after a site change', async () => {
  const live = api.getTinytrafficRealtime
  live.mockResolvedValueOnce({ data: { visitors: 8 } })
  const { key, wrapper, state } = mountRealtime()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(live).not.toHaveBeenCalled()
  key.value = 'one'
  await flushPromises()
  expect(state.realtime.value).toBe(8)

  let resolve!: (value: unknown) => void
  live.mockReturnValueOnce(new Promise((done) => (resolve = done)))
  const pending = state.refreshRealtime()
  expect(state.refreshRealtime()).toBe(pending)
  await vi.advanceTimersByTimeAsync(30_000)
  expect(live).toHaveBeenCalledTimes(2)
  live.mockResolvedValueOnce({ data: { visitors: 0 } })
  key.value = 'two'
  expect(state.realtime.value).toBeUndefined()
  expect(live.mock.calls[1]![0].signal.aborted).toBe(true)
  expect(live).toHaveBeenCalledTimes(3)
  await flushPromises()
  resolve({ data: { visitors: 99 } })
  await pending
  expect(state.realtime.value).toBe(0)
  key.value = undefined
  expect(state.realtime.value).toBeUndefined()
  expect(vi.getTimerCount()).toBe(0)
  wrapper.unmount()
})

it('shares one pending request until the last consumer leaves', async () => {
  const live = api.getTinytrafficRealtime.mockImplementation(() => new Promise(() => {}))
  const first = mountRealtime('shared')
  const second = mountRealtime('shared')
  expect(live).toHaveBeenCalledOnce()
  const signal = live.mock.calls[0]![0].signal
  first.wrapper.unmount()
  expect(signal.aborted).toBe(false)
  second.wrapper.unmount()
  expect(signal.aborted).toBe(true)
})

it('pauses while hidden, refreshes on return and aborts on unmount', async () => {
  const live = api.getTinytrafficRealtime.mockImplementation(() => new Promise(() => {}))
  setHidden(true)
  const { wrapper, state } = mountRealtime('one')
  expect(live).not.toHaveBeenCalled()
  setHidden(false)
  expect(live).toHaveBeenCalledOnce()
  setHidden(true)
  expect(live.mock.calls[0]![0].signal.aborted).toBe(true)
  await state.refreshRealtime()
  await vi.advanceTimersByTimeAsync(90_000)
  expect(live).toHaveBeenCalledOnce()
  setHidden(false)
  expect(live).toHaveBeenCalledTimes(2)
  wrapper.unmount()
  expect(live.mock.calls[1]![0].signal.aborted).toBe(true)
  setHidden(true)
  setHidden(false)
  expect(live).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
})

it('removes a stale widget snapshot on failure and recovers on the next refresh', async () => {
  const site = api.getTinytrafficSite
  const data = { configured: true, domain: 'example.org', site: { id: 1, visitors24h: 42 } }
  site
    .mockResolvedValueOnce({ data })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({
      data: { ...data, site: { id: 1, visitors24h: 43 } },
    })
  api.getTinytrafficRealtime.mockResolvedValue({ data: { visitors: 3 } })
  const wrapper = mount(StatsWidget, {
    global: { stubs: { WidgetCard: { template: '<div><slot /></div>' }, RouterLink: true } },
  })
  await flushPromises()
  expect(wrapper.get('.tt-widget__value').text()).toBe('42')
  await vi.advanceTimersByTimeAsync(300_000)
  expect(wrapper.get('[role="alert"]').text()).toBe('失败')
  expect(wrapper.find('.tt-widget__value').exists()).toBe(false)
  expect(wrapper.text()).not.toContain('位访客在线')
  await vi.advanceTimersByTimeAsync(300_000)
  expect(wrapper.get('.tt-widget__value').text()).toBe('43')
  expect(wrapper.text()).toContain('3 位访客在线')
  wrapper.unmount()
  expect(vi.getTimerCount()).toBe(0)
})

it('refreshes the widget snapshot independently and distinguishes missing counts from zero', async () => {
  const site = api.getTinytrafficSite
  const live = api.getTinytrafficRealtime
  const data = { configured: true, domain: 'example.org', site: { id: 1 } }
  site.mockResolvedValueOnce({ data }).mockResolvedValue({
    data: { ...data, site: { id: 1, visitors24h: 0 } },
  })
  live.mockResolvedValueOnce({ data: { visitors: 4 } }).mockResolvedValue({ data: { visitors: 7 } })
  const wrapper = mount(StatsWidget, {
    global: { stubs: { WidgetCard: { template: '<div><slot /></div>' }, RouterLink: true } },
  })
  await flushPromises()
  expect(wrapper.get('.tt-widget__value').text()).toBe('–')
  expect(wrapper.text()).toContain('4 位访客在线')
  await vi.advanceTimersByTimeAsync(30_000)
  expect(wrapper.text()).toContain('7 位访客在线')
  expect(site).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(270_000)
  expect(site).toHaveBeenCalledTimes(2)
  expect(wrapper.get('.tt-widget__value').text()).toBe('0')
  setHidden(true)
  await vi.advanceTimersByTimeAsync(300_000)
  expect(site).toHaveBeenCalledTimes(2)
  site.mockReturnValueOnce(new Promise(() => {}))
  setHidden(false)
  expect(site).toHaveBeenCalledTimes(3)
  wrapper.unmount()
  expect(site.mock.calls[2]![0].signal.aborted).toBe(true)
  expect(vi.getTimerCount()).toBe(0)
})
