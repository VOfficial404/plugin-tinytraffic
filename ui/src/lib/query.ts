import type { LocationQuery } from 'vue-router'
import {
  DEFAULT_PERIOD,
  decodeFilter,
  encodeFilter,
  isPeriod,
  metrics,
  type Filter,
  type Period,
  type StatsRange,
} from './dims'

const MAX_FILTERS = 10
const MAX_VALUE_LENGTH = 500

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function statsRange(period: Period, from: string, to: string): StatsRange | undefined {
  if (period !== 'custom') return { period }
  if (validDate(from) && validDate(to) && from <= to) return { period, from, to }
}

function filterIssue(filters: Filter[], filter: Filter | null) {
  if (!filter || decodeFilter(encodeFilter(filter))?.dim !== filter.dim) return '筛选维度无效。'
  if (filter.value.length > MAX_VALUE_LENGTH) return `筛选值不能超过 ${MAX_VALUE_LENGTH} 个字符。`
  if (filters.length >= MAX_FILTERS) return `最多可添加 ${MAX_FILTERS} 个筛选条件。`
  return ''
}

export function toggle(filters: Filter[], filter: Filter) {
  const previous = filters.find((item) => item.dim === filter.dim)
  const others = filters.filter((item) => item.dim !== filter.dim)
  if (previous?.value === filter.value) return { filters: others, warning: '' }
  const warning = filterIssue(others, filter)
  return { filters: warning ? filters : [...others, filter], warning }
}

export function readStatsQuery(query: LocationQuery) {
  const first = (key: string) => [query[key]].flat()[0] ?? ''
  const requested = first('period')
  const period = isPeriod(requested) ? requested : DEFAULT_PERIOD
  const metric = metrics.find((item) => item.key === first('metric'))
  const warnings = new Set<string>()
  if (requested && requested !== period) warnings.add('时间范围无效，已使用过去 30 天。')
  if (first('metric') && !metric) warnings.add('指标无效，已使用访客。')
  const filters: Filter[] = []
  for (const raw of [query.f].flat()) {
    if (raw === undefined) continue
    const filter = decodeFilter(raw ?? '')
    const issue = filterIssue(filters, filter)
    if (issue || !filter) warnings.add(`已忽略筛选条件。${issue}`)
    else if (filters.some((item) => item.dim === filter.dim))
      warnings.add('相同维度仅保留第一个筛选条件。')
    else filters.push(filter)
  }
  return {
    period,
    from: first('from'),
    to: first('to'),
    metricKey: metric?.key ?? 'visitors',
    filters,
    warning: [...warnings].join(' '),
  }
}
