import { describe, expect, it } from 'vitest'
import { panels } from '../dims'
import { readStatsQuery, statsRange, toggle } from '../query'

const ten = panels
  .flatMap((panel) => panel.dims)
  .slice(0, 10)
  .map((dim) => `${dim}:x`)

describe('statistics query', () => {
  it('applies the filter count limit after dimension replacement', () => {
    const { filters, warning } = readStatsQuery({ f: [...ten, 'event:goal'] })
    expect(filters).toHaveLength(10)
    expect(warning).toContain('10')
    const rejected = toggle(filters, { dim: 'event', value: 'goal' })
    expect(rejected.filters).toBe(filters)
    expect(rejected.warning).toContain('10')
    const replacement = { dim: 'source', value: '' }
    const next = toggle(filters, replacement)
    expect(next.warning).toBe('')
    expect(next.filters).toHaveLength(10)
    expect(next.filters).toContainEqual(replacement)
    expect(toggle(next.filters, replacement).filters).toHaveLength(9)
  })

  it('counts UTF-16 units in the value only and preserves colons and empty values', () => {
    const value = '🌍'.repeat(250)
    const { filters, warning } = readStatsQuery({
      f: [
        `page:${value}`,
        `event:${value}x`,
        'source:',
        'hostname:a:b',
        'source:other',
        'toString:v',
        null,
      ],
    })
    expect(filters).toEqual([
      { dim: 'page', value },
      { dim: 'source', value: '' },
      { dim: 'hostname', value: 'a:b' },
    ])
    expect(warning).toContain('500')
    expect(toggle([], { dim: 'page', value }).warning).toBe('')
    expect(toggle(filters, { dim: 'page', value: value + 'x' }).filters).toBe(filters)
    expect(toggle([], { dim: 'invalid', value: '' }).warning).toBeTruthy()
  })

  it.each(['2025-02-29', '2024-04-31', '2024-13-01', '2024-2-01', '', '0000-01-01'])(
    'rejects %s',
    (date) => {
      expect(statsRange('custom', date, '2026-01-01')).toBeUndefined()
    },
  )

  it('accepts a leap day and rejects reversed ranges', () => {
    expect(statsRange('custom', '2024-02-29', '2024-02-29')).toEqual({
      period: 'custom',
      from: '2024-02-29',
      to: '2024-02-29',
    })
    expect(statsRange('custom', '2024-03-01', '2024-02-29')).toBeUndefined()
  })
})
