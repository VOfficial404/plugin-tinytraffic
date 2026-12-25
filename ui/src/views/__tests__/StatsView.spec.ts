import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { panels } from '@/lib/dims'
import BreakdownPanel from '@/components/BreakdownPanel.vue'
import StatsView from '../StatsView.vue'

type Options = { signal: AbortSignal }
type StatsRequest = (
  query: { period: string; filter: string[] },
  options: Options,
) => Promise<unknown>
type SiteRequest = (options: Options) => Promise<unknown>
const api = vi.hoisted(() => ({
  getTinytrafficSite: vi.fn<SiteRequest>(),
  getTinytrafficAggregate: vi.fn<StatsRequest>(),
  getTinytrafficTimeseries: vi.fn<StatsRequest>(),
  getTinytrafficBreakdown: vi.fn<StatsRequest>(),
  getTinytrafficRealtime: vi.fn<SiteRequest>(),
}))
vi.mock('@/api', () => ({ statsApi: api, quiet: { mute: true }, errorMessage: String }))
vi.mock('@halo-dev/components', () => ({
  VCard: { template: '<section><slot name="actions"/><slot/></section>' },
  VPageHeader: { template: '<header><slot name="actions"/></header>' },
  VButton: { template: '<button><slot/></button>' },
  VSpace: { template: '<div><slot/></div>' },
  VEmpty: { props: ['message'], template: '<div>{{ message }}<slot name="actions"/></div>' },
  VLoading: 'progress',
  IconExternalLinkLine: 'i',
  IconRefreshLine: 'i',
  IconSettings: 'i',
}))
vi.mock('@/components/TrafficChart.vue', () => ({
  default: {
    props: ['points'],
    template: '<div class="trend">{{ points[0]?.date }}</div>',
  },
}))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((success, failure) => {
    resolve = success
    reject = failure
  })
  return { promise, resolve, reject }
}

const site = { configured: true, endpoint: 'one', domain: 'test.example', site: { id: 7 } }
const rows = (value: string) => ({
  data: { rows: [{ value, visitors: 2, count: 3 }], totalVisitors: 2 },
})
const aggregate = (visitors: number) => ({
  data: {
    current: {
      visitors,
      visits: 1,
      pageviews: 2,
      viewsPerVisit: 2,
      bounceRate: 0,
      visitDuration: 1,
    },
  },
})

enableAutoUnmount(afterEach)
afterEach(() => vi.unstubAllGlobals())
beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('IntersectionObserver', undefined)
  api.getTinytrafficSite.mockResolvedValue({ data: site })
  api.getTinytrafficAggregate.mockResolvedValue(aggregate(123))
  api.getTinytrafficTimeseries.mockResolvedValue({ data: { points: [{ date: '2020-01-01' }] } })
  api.getTinytrafficRealtime.mockResolvedValue({ data: { visitors: 9 } })
  api.getTinytrafficBreakdown.mockResolvedValue(rows('old-row'))
})

async function render(url = '/') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: StatsView }],
  })
  await router.push(url)
  const wrapper = mount(StatsView, {
    global: {
      plugins: [router],
      stubs: { HasPermission: true, PluginDetailModal: true },
    },
  })
  await flushPromises()
  return {
    wrapper,
    router,
    refresh: async () => {
      await wrapper.get('header button').trigger('click')
      await flushPromises()
    },
  }
}

it('requests each resource once per refresh, including endpoint and configuration changes', async () => {
  const { wrapper, refresh } = await render()
  expect(wrapper.text()).toContain('9 位访客在线')
  await refresh()
  api.getTinytrafficSite.mockResolvedValueOnce({ data: { ...site, endpoint: 'two' } })
  await refresh()
  api.getTinytrafficSite.mockResolvedValueOnce({ data: { configured: false, missing: ['domain'] } })
  await refresh()
  expect(wrapper.text()).not.toContain('old-row')
  expect(wrapper.text()).not.toContain('123')
  expect(wrapper.text()).not.toContain('在线')
  await refresh()
  expect(api.getTinytrafficSite).toHaveBeenCalledTimes(5)
  expect(api.getTinytrafficAggregate).toHaveBeenCalledTimes(4)
  expect(api.getTinytrafficTimeseries).toHaveBeenCalledTimes(4)
  expect(api.getTinytrafficRealtime).toHaveBeenCalledTimes(4)
  expect(api.getTinytrafficBreakdown).toHaveBeenCalledTimes(4 * panels.length)
})

it('clears old values and isolates failed resources even for identical queries', async () => {
  const { wrapper, refresh } = await render()
  expect(wrapper.text()).toContain('123')
  api.getTinytrafficAggregate.mockRejectedValueOnce('aggregate error')
  api.getTinytrafficBreakdown.mockRejectedValue('ranking error')
  await refresh()
  expect(wrapper.text()).not.toContain('123')
  expect(wrapper.text()).toContain('aggregate error')
  expect(wrapper.text()).toContain('ranking error')
  expect(wrapper.text()).not.toContain('old-row')
  expect(wrapper.text()).toContain('2020-01-01')
  api.getTinytrafficTimeseries.mockRejectedValueOnce('series error')
  await refresh()
  expect(wrapper.text()).toContain('123')
  expect(wrapper.text()).not.toContain('aggregate error')
  expect(wrapper.text()).toContain('series error')
  expect(wrapper.text()).not.toContain('2020-01-01')
  api.getTinytrafficSite.mockRejectedValueOnce('site error')
  await refresh()
  expect(wrapper.text()).toContain('site error')
  expect(wrapper.text()).not.toContain('123')
})

it('restores and sanitizes URLs, waits for valid dates and rejects oversized row clicks', async () => {
  const long = 'x'.repeat(501)
  api.getTinytrafficBreakdown.mockResolvedValue(rows(long))
  const { wrapper, router } = await render(
    `/?period=custom&from=2025-02-29&to=2025-03-01&f=page:/a&f=source:${long}&keep=1`,
  )
  expect(wrapper.text()).toContain('有效')
  expect(wrapper.text()).toContain('500')
  expect(api.getTinytrafficAggregate).not.toHaveBeenCalled()
  expect(api.getTinytrafficBreakdown).not.toHaveBeenCalled()
  await wrapper.get('input').setValue('2025-02-28')
  await flushPromises()
  expect(api.getTinytrafficAggregate.mock.calls[0]![0]).toEqual({
    period: 'custom',
    from: '2025-02-28',
    to: '2025-03-01',
    filter: ['page:/a'],
  })
  await wrapper.get('.tt-chip button').trigger('click')
  await flushPromises()
  expect(router.currentRoute.value.query.keep).toBe('1')
  expect(router.currentRoute.value.query.f).toBeUndefined()
  expect(wrapper.text()).not.toContain('500')
  await wrapper.get('.tt-row').trigger('click')
  expect(wrapper.text()).toContain('500')
  expect(api.getTinytrafficAggregate).toHaveBeenCalledTimes(2)
  await router.push('/?period=7d&f=source:a&f=page:b&metric=visits')
  await flushPromises()
  expect(wrapper.findAll('.tt-chip')).toHaveLength(2)
  expect(wrapper.get('.tt-stats__chart-head').text()).toContain('访问次数')
  await wrapper.get('.tt-stats__clear').trigger('click')
  await flushPromises()
  expect(wrapper.find('.tt-chip').exists()).toBe(false)
})

it('cancels superseded ranges and filters, ignoring late success and failure', async () => {
  const { wrapper } = await render()
  const late = deferred<ReturnType<typeof aggregate>>()
  const failure = deferred<never>()
  api.getTinytrafficAggregate.mockReturnValueOnce(late.promise)
  api.getTinytrafficTimeseries.mockReturnValueOnce(failure.promise)
  await wrapper.get('select').setValue('7d')
  await flushPromises()
  expect(wrapper.text()).not.toContain('123')
  expect(wrapper.find('.trend').exists()).toBe(false)
  await wrapper.get('.tt-row').trigger('click')
  await flushPromises()
  expect(api.getTinytrafficAggregate.mock.calls[1]![1].signal.aborted).toBe(true)
  expect(api.getTinytrafficTimeseries.mock.calls[1]![1].signal.aborted).toBe(true)
  late.resolve(aggregate(888))
  failure.reject('obsolete')
  await flushPromises()
  expect(wrapper.text()).toContain('123')
  expect(wrapper.text()).not.toContain('888')
  expect(wrapper.text()).not.toContain('obsolete')
  const pending = deferred<never>()
  api.getTinytrafficSite.mockReturnValueOnce(pending.promise)
  await wrapper.get('header button').trigger('click')
  expect(wrapper.text()).not.toContain('123')
  wrapper.unmount()
  expect(api.getTinytrafficSite.mock.calls[1]![0].signal.aborted).toBe(true)
  pending.reject('cancelled')
})

it('loads only visible rankings, guards immediate old clicks and disconnects on unmount', async () => {
  let show!: (visible: boolean) => void
  const disconnect = vi.fn<IntersectionObserver['disconnect']>()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        show = (isIntersecting) => callback([{ isIntersecting }])
      }
      observe() {}
      disconnect = disconnect
    },
  )
  const wrapper = mount(BreakdownPanel, {
    props: {
      panel: panels[0]!,
      range: { period: 'today' },
      filters: [],
      siteKey: 'A',
    },
  })
  expect(api.getTinytrafficBreakdown).not.toHaveBeenCalled()
  show(true)
  await flushPromises()
  const old = wrapper.get('.tt-row').element as HTMLButtonElement
  const pending = deferred<ReturnType<typeof rows>>()
  api.getTinytrafficBreakdown.mockReturnValueOnce(pending.promise)
  const change = wrapper.findAll('[role=tab]')[1]!.trigger('click')
  old.click()
  await change
  expect(wrapper.emitted('filter')).toBeUndefined()
  expect(wrapper.find('.tt-row').exists()).toBe(false)
  show(false)
  await wrapper.setProps({ siteKey: 'B' })
  expect(api.getTinytrafficBreakdown.mock.calls[1]![1].signal.aborted).toBe(true)
  expect(api.getTinytrafficBreakdown).toHaveBeenCalledTimes(2)
  api.getTinytrafficBreakdown.mockResolvedValueOnce(rows('new'))
  show(true)
  await flushPromises()
  pending.resolve(rows('obsolete'))
  await flushPromises()
  await wrapper.get('.tt-row').trigger('click')
  expect(wrapper.emitted('filter')).toEqual([[{ dim: 'referrer', value: 'new' }]])
  wrapper.unmount()
  expect(disconnect).toHaveBeenCalledOnce()
})

it('only reuses fresh ranking tabs in the same site, query and refresh cycle', async () => {
  const wrapper = mount(BreakdownPanel, {
    props: { panel: panels[0]!, range: { period: '7d' }, filters: [], siteKey: 'A' },
  })
  const start = Date.now()
  const now = vi.spyOn(Date, 'now')
  try {
    await flushPromises()
    const tabs = wrapper.findAll('[role=tab]')
    await tabs[1]!.trigger('click')
    await flushPromises()
    expect(tabs[1]!.attributes('aria-selected')).toBe('true')
    expect(api.getTinytrafficBreakdown).toHaveBeenCalledTimes(2)
    await tabs[0]!.trigger('click')
    await flushPromises()
    expect(tabs[0]!.attributes('aria-selected')).toBe('true')
    expect(api.getTinytrafficBreakdown).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('old-row')
    now.mockReturnValue(start + 12_000)
    await tabs[1]!.trigger('click')
    await flushPromises()
    expect(api.getTinytrafficBreakdown).toHaveBeenCalledTimes(3)
    await wrapper.setProps({ suspended: true })
    await wrapper.setProps({ suspended: false })
    await flushPromises()
    await wrapper.setProps({ filters: [{ dim: 'country', value: 'CN' }] })
    await flushPromises()
    await wrapper.setProps({ siteKey: 'B' })
    await flushPromises()
    expect(api.getTinytrafficBreakdown).toHaveBeenCalledTimes(6)
  } finally {
    now.mockRestore()
  }
})

it('uses only the latest site and query when refreshes overlap', async () => {
  const { wrapper, router, refresh } = await render()
  const obsolete = deferred<{ data: typeof site }>()
  const current = deferred<{ data: typeof site }>()
  api.getTinytrafficSite.mockReturnValueOnce(obsolete.promise).mockReturnValueOnce(current.promise)
  await refresh()
  await router.push('/?period=7d&f=source:new')
  await refresh()
  expect(api.getTinytrafficSite.mock.calls[1]![0].signal.aborted).toBe(true)
  expect(api.getTinytrafficAggregate).toHaveBeenCalledTimes(1)
  expect(wrapper.text()).not.toContain('old-row')
  current.resolve({ data: { ...site, domain: 'new.example', site: { id: 8 } } })
  await flushPromises()
  obsolete.resolve({ data: site })
  await flushPromises()
  expect(wrapper.text()).toContain('new.example')
  expect(wrapper.text()).not.toContain('test.example')
  expect(api.getTinytrafficAggregate.mock.calls[1]![0]).toEqual({
    period: '7d',
    filter: ['source:new'],
  })
  await router.push('/?period=7d&f=source:new&metric=visits')
  await flushPromises()
  expect(api.getTinytrafficAggregate).toHaveBeenCalledTimes(2)
  expect(api.getTinytrafficTimeseries).toHaveBeenCalledTimes(2)
  expect(api.getTinytrafficBreakdown).toHaveBeenCalledTimes(2 * panels.length)
  expect(api.getTinytrafficRealtime).toHaveBeenCalledTimes(2)
})
