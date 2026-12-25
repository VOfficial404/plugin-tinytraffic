<script setup lang="ts">
import { periods, type Period } from '@/lib/dims'
import { formatCount } from '@/lib/format'

defineProps<{ domain?: string; realtime?: number; customValid: boolean }>()
const period = defineModel<Period>('period', { required: true })
const customFrom = defineModel<string>('from', { required: true })
const customTo = defineModel<string>('to', { required: true })
</script>

<template>
  <div class="tt-stats__bar">
    <div class="tt-stats__site">
      <strong>{{ domain }}</strong>
      <span v-if="realtime !== undefined" class="tt-stats__live" title="过去 5 分钟内的访客">
        <span class="tt-stats__live-dot" aria-hidden="true"></span>
        {{ formatCount(realtime) }} 位访客在线
      </span>
    </div>

    <div class="tt-stats__controls">
      <label class="tt-stats__field">
        <span>时间范围</span>
        <select v-model="period">
          <option v-for="item in periods" :key="item.value" :value="item.value">
            {{ item.label }}
          </option>
        </select>
      </label>
      <template v-if="period === 'custom'">
        <label class="tt-stats__field">
          <span>开始</span>
          <input v-model="customFrom" type="date" :max="customTo || undefined" />
        </label>
        <label class="tt-stats__field">
          <span>结束</span>
          <input v-model="customTo" type="date" :min="customFrom || undefined" />
        </label>
      </template>
    </div>
  </div>

  <p v-if="period === 'custom' && !customValid" class="tt-stats__hint" role="status">
    请选择有效的开始和结束日期，结束日期不能早于开始日期。
  </p>
</template>

<style lang="scss" scoped>
.tt-stats__bar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 24px;
  align-items: flex-end;
  justify-content: space-between;
}

.tt-stats__site {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  align-items: center;
  min-width: 0;
  color: var(--tt-text);
  font-size: 16px;
  line-height: 32px;

  strong {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
}

.tt-stats__live {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  color: var(--tt-text-secondary);
  font-size: 13px;
}

.tt-stats__live-dot {
  width: 8px;
  height: 8px;
  background: var(--tt-up);
  border-radius: 50%;
}

.tt-stats__controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: flex-end;
}

.tt-stats__field {
  display: flex;
  flex-direction: column;
  gap: 2px;
  color: var(--tt-text-secondary);
  font-size: 12px;
  line-height: 16px;

  select,
  input {
    height: 32px;
    padding: 0 8px;
    background: var(--tt-surface);
    border: 1px solid #d1d5db;
    border-radius: 4px;
    color: var(--tt-text);
    font: inherit;
    font-size: 13px;

    &:focus-visible {
      border-color: var(--tt-series);
      outline: 2px solid var(--tt-series);
      outline-offset: -1px;
    }
  }

  select {
    padding-right: 28px;
  }
}

.tt-stats__hint {
  margin: 0;
  color: var(--tt-text-secondary);
  font-size: 13px;
}
</style>
