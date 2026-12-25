import { metricDef } from '@/lib/dims'
import { mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import MetricTiles from '../MetricTiles.vue'
import TrafficChart from '../TrafficChart.vue'

const point = {
  date: '2026-01-01',
  visitors: 1,
  visits: 2,
  pageviews: 0,
  viewsPerVisit: 0.02,
  bounceRate: 0.2,
  visitDuration: 1,
}

class Observer {
  static instances: Observer[] = []
  observe = vi.fn<ResizeObserver['observe']>()
  disconnect = vi.fn<ResizeObserver['disconnect']>()
  constructor(private callback: ResizeObserverCallback) {
    Observer.instances.push(this)
  }
  async resize(width: number) {
    this.callback([{ contentRect: { width } } as ResizeObserverEntry], this as ResizeObserver)
    await nextTick()
  }
  unobserve = vi.fn<ResizeObserver['unobserve']>()
}

afterEach(() => {
  Observer.instances = []
  vi.unstubAllGlobals()
})

it('rebinds to each new plot and ignores callbacks from detached nodes', async () => {
  vi.stubGlobal('ResizeObserver', Observer)
  const wrapper = mount(TrafficChart, {
    props: { points: [point], interval: 'day', metric: metricDef('visitors'), table: true },
  })
  expect(wrapper.findAll('tbody td').map((cell) => cell.text())).toEqual([
    '1',
    '2',
    '0',
    '0.02',
    '0.2%',
    '1秒',
  ])
  expect(Observer.instances).toHaveLength(0)
  await wrapper.setProps({ table: false })
  const first = Observer.instances[0]!
  expect(first.observe).toHaveBeenCalledWith(wrapper.get('.tt-chart__plot').element)
  await first.resize(640)
  const labels = () =>
    wrapper.findAll('.tt-chart__axis text[dominant-baseline]').map((t) => t.text())
  expect(labels()).toEqual(['0', '1'])
  await wrapper.setProps({ metric: metricDef('viewsPerVisit') })
  expect(labels()).toEqual(['0', '0.01', '0.02'])
  await wrapper.setProps({ metric: metricDef('bounceRate') })
  expect(labels()).toEqual(['0%', '0.1%', '0.2%'])
  await wrapper.setProps({ table: true })
  expect(first.disconnect).toHaveBeenCalledOnce()
  await wrapper.setProps({ table: false })
  const second = Observer.instances[1]!
  expect(second.observe).toHaveBeenCalledWith(wrapper.get('.tt-chart__plot').element)
  await second.resize(480)
  await first.resize(900)
  expect(wrapper.get('svg').attributes('width')).toBe('480')
  wrapper.unmount()
  expect(second.disconnect).toHaveBeenCalledOnce()
})

it('keeps zero distinct from unavailable metrics and emits the selected key', async () => {
  const wrapper = mount(MetricTiles, {
    props: { current: { ...point, visitors: NaN }, previous: point, selected: 'visitors' },
  })
  const values = wrapper.findAll('.tt-tile__value')
  expect(values[0]!.text()).toBe('–')
  expect(values[2]!.text()).toBe('0')
  await values[2]!.trigger('click')
  expect(wrapper.emitted('select')).toEqual([['pageviews']])
  wrapper.unmount()
})
