import type { TinytrafficMetrics } from '@/api'
import { formatCompact, formatDecimal, formatDuration, formatPercent } from './format'

export type MetricKey = keyof TinytrafficMetrics

export interface MetricDef {
  key: MetricKey
  label: string
  /** What the metric counts, for readers who don't know the term. */
  hint: string
  /** Whether a rise is good news. */
  upIsGood: boolean
  minStep?: number
  format: (value: number) => string
}

export const metrics: MetricDef[] = [
  {
    key: 'visitors',
    label: '访客',
    hint: '独立访客数。访客标识每天更换，同一个人在两天内访问会计为两位访客。',
    upIsGood: true,
    minStep: 1,
    format: formatCompact,
  },
  {
    key: 'visits',
    label: '访问次数',
    hint: '会话数。超过 30 分钟没有活动，一次访问即结束。',
    upIsGood: true,
    minStep: 1,
    format: formatCompact,
  },
  {
    key: 'pageviews',
    label: '浏览量',
    hint: '页面被打开的次数。',
    upIsGood: true,
    minStep: 1,
    format: formatCompact,
  },
  {
    key: 'viewsPerVisit',
    label: '每次访问浏览量',
    hint: '浏览量除以访问次数。',
    upIsGood: true,
    minStep: 0.01,
    format: formatDecimal,
  },
  {
    key: 'bounceRate',
    label: '跳出率',
    hint: '只有一次事件的访问所占的比例。',
    upIsGood: false,
    minStep: 0.1,
    format: formatPercent,
  },
  {
    key: 'visitDuration',
    label: '访问时长',
    hint: '平均每次访问持续的时间。',
    upIsGood: true,
    minStep: 1,
    format: formatDuration,
  },
]

export function metricDef(key: MetricKey): MetricDef {
  return metrics.find((metric) => metric.key === key) ?? metrics[0]!
}
