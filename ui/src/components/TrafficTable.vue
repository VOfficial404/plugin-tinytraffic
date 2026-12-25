<script setup lang="ts">
import type { TinytrafficPoint } from '@/api'
import { metrics } from '@/lib/dims'
import { formatBucket, type Interval } from '@/lib/format'

defineProps<{ points: TinytrafficPoint[]; interval: Interval }>()
</script>

<template>
  <div class="tt-chart__table">
    <table>
      <thead>
        <tr>
          <th scope="col">时间</th>
          <th v-for="column in metrics" :key="column.key" scope="col" class="tt-chart__number">
            {{ column.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="point in points" :key="point.date">
          <th scope="row">{{ formatBucket(point.date, interval) }}</th>
          <td v-for="column in metrics" :key="column.key" class="tt-chart__number">
            {{ column.format(point[column.key]) }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style lang="scss" scoped>
.tt-chart__table {
  max-height: 260px;
  overflow: auto;

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }

  th,
  td {
    padding: 6px 12px;
    border-bottom: 1px solid var(--tt-hairline);
    color: var(--tt-text);
    font-weight: 400;
    text-align: left;
    white-space: nowrap;
  }

  thead th {
    position: sticky;
    top: 0;
    background: var(--tt-surface);
    color: var(--tt-text-secondary);
    font-weight: 500;
  }
}

.tt-chart__number {
  font-variant-numeric: tabular-nums;
  text-align: right !important;
}
</style>
