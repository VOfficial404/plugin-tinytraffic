<script setup lang="ts">
import { dimLabel, valueLabel, type Filter } from '@/lib/dims'

defineProps<{ filters: Filter[] }>()
const emit = defineEmits<{ remove: [filter: Filter]; clear: [] }>()
</script>

<template>
  <div v-if="filters.length" class="tt-stats__filters" aria-label="当前筛选条件">
    <span v-for="filter in filters" :key="filter.dim" class="tt-chip">
      <span class="tt-chip__dim">{{ dimLabel(filter.dim) }}</span>
      <span class="tt-chip__value">{{ valueLabel(filter.dim, filter.value) }}</span>
      <button
        type="button"
        :aria-label="`移除“${dimLabel(filter.dim)}”筛选`"
        @click="emit('remove', filter)"
      >
        ×
      </button>
    </span>
    <button v-if="filters.length > 1" type="button" class="tt-stats__clear" @click="emit('clear')">
      全部清除
    </button>
  </div>
</template>

<style lang="scss" scoped>
.tt-stats__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.tt-chip {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  max-width: 100%;
  padding: 2px 4px 2px 10px;
  background: var(--tt-surface);
  border: 1px solid var(--tt-hairline);
  border-radius: 999px;
  font-size: 13px;
  line-height: 22px;

  button {
    flex: none;
    width: 22px;
    height: 22px;
    padding: 0;
    background: none;
    border: 0;
    border-radius: 50%;
    color: var(--tt-text-secondary);
    font-size: 16px;
    line-height: 1;
    cursor: pointer;

    &:hover {
      background: var(--tt-hover);
      color: var(--tt-text);
    }

    &:focus-visible {
      outline: 2px solid var(--tt-series);
    }
  }
}

.tt-chip__dim {
  flex: none;
  color: var(--tt-text-secondary);
}

.tt-chip__value {
  overflow: hidden;
  color: var(--tt-text);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tt-stats__clear {
  padding: 2px 8px;
  background: none;
  border: 0;
  border-radius: 4px;
  color: var(--tt-text-secondary);
  font: inherit;
  font-size: 13px;
  line-height: 22px;
  cursor: pointer;

  &:hover {
    background: var(--tt-hover);
    color: var(--tt-text);
  }

  &:focus-visible {
    outline: 2px solid var(--tt-series);
  }
}
</style>
