<script setup lang="ts">
import BreakdownPanel from '@/components/BreakdownPanel.vue'
import MetricTiles from '@/components/MetricTiles.vue'
import TrafficChart from '@/components/TrafficChart.vue'
import FilterChips from '@/components/FilterChips.vue'
import StatsToolbar from '@/components/StatsToolbar.vue'
import { useStatsOverview } from '@/composables/useStatsOverview'
import { useStatsQuery } from '@/composables/useStatsQuery'
import { metricDef, panels } from '@/lib/dims'
import { nowInTimezone, type Interval } from '@/lib/format'
import {
  IconExternalLinkLine,
  IconRefreshLine,
  IconSettings,
  VButton,
  VCard,
  VEmpty,
  VLoading,
  VPageHeader,
  VSpace,
} from '@halo-dev/components'
import { computed, ref } from 'vue'
import RiBarChartBoxLine from '~icons/ri/bar-chart-box-line'

const PLUGIN_NAME = 'tinytraffic'
const missingLabels: Record<string, string> = {
  endpoint: 'tinytraffic 地址',
  domain: '站点域名',
  apiKey: 'API 密钥',
}

const { period, from, to, metricKey, range, filters, warning, toggleFilter, clearFilters } =
  useStatsQuery()
const {
  status,
  statusError,
  statusLoading,
  siteKey,
  realtime,
  refresh,
  overview,
  overviewError,
  overviewLoading,
  series,
  seriesError,
  seriesLoading,
} = useStatsOverview(range, filters)
const showTable = ref(false)
const settingsVisible = ref(false)

function openDashboard() {
  const url = status.value?.dashboardUrl
  if (url) {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
}

function onSettingsClose() {
  settingsVisible.value = false
  refresh()
}

const interval = computed<Interval>(() => {
  const value = series.value?.query?.interval
  return value === 'hour' || value === 'month' ? value : 'day'
})

/** Buckets that have not begun yet (the rest of today, of this month) are left off the chart. */
const points = computed(() => {
  const all = series.value?.points ?? []
  const now = nowInTimezone(series.value?.query?.timezone ?? status.value?.site?.timezone)
  return now ? all.filter((point) => point.date <= now) : all
})

const metric = computed(() => metricDef(metricKey.value))
</script>

<template>
  <PluginDetailModal v-if="settingsVisible" :name="PLUGIN_NAME" @close="onSettingsClose" />

  <VPageHeader title="访问统计">
    <template #icon>
      <RiBarChartBoxLine />
    </template>
    <template #actions>
      <VSpace>
        <VButton v-if="status?.dashboardUrl" size="sm" @click="openDashboard">
          <template #icon>
            <IconExternalLinkLine />
          </template>
          在 tinytraffic 中打开
        </VButton>
        <VButton
          size="sm"
          :loading="statusLoading || overviewLoading || seriesLoading"
          @click="refresh"
        >
          <template #icon>
            <IconRefreshLine />
          </template>
          刷新
        </VButton>
        <HasPermission :permissions="['system:plugins:manage']">
          <VButton size="sm" @click="settingsVisible = true">
            <template #icon>
              <IconSettings />
            </template>
            设置
          </VButton>
        </HasPermission>
      </VSpace>
    </template>
  </VPageHeader>

  <div class="tt-stats">
    <VLoading v-if="statusLoading && !status && !statusError" />

    <VCard v-else-if="statusError">
      <VEmpty title="无法获取统计数据" :message="statusError">
        <template #actions>
          <VSpace>
            <VButton @click="refresh">重试</VButton>
            <HasPermission :permissions="['system:plugins:manage']">
              <VButton type="secondary" @click="settingsVisible = true">检查设置</VButton>
            </HasPermission>
          </VSpace>
        </template>
      </VEmpty>
    </VCard>

    <VCard v-else-if="status && !status.configured">
      <VEmpty
        title="还差一步就能看到数据"
        :message="`请在插件设置中填写：${status.missing.map((key) => missingLabels[key] ?? key).join('、')}。`"
      >
        <template #actions>
          <HasPermission :permissions="['system:plugins:manage']">
            <VButton type="secondary" @click="settingsVisible = true">打开设置</VButton>
          </HasPermission>
        </template>
      </VEmpty>
    </VCard>

    <template v-else-if="status">
      <StatsToolbar
        v-model:period="period"
        v-model:from="from"
        v-model:to="to"
        :domain="status.domain"
        :realtime="statusLoading ? undefined : realtime"
        :custom-valid="!!range"
      />
      <p v-if="warning" class="tt-stats__error" role="alert">{{ warning }}</p>
      <FilterChips :filters="filters" @remove="toggleFilter" @clear="clearFilters" />

      <VCard v-if="range" :body-class="['tt-stats__overview']" class="tt-stats__card">
        <p v-if="overviewError" class="tt-stats__error" role="alert">
          汇总加载失败。{{ overviewError }}
        </p>
        <div :aria-busy="statusLoading || overviewLoading || seriesLoading">
          <MetricTiles
            :current="overview?.current"
            :previous="overview?.previous"
            :selected="metricKey"
            @select="metricKey = $event"
          />
          <div class="tt-stats__chart">
            <div class="tt-stats__chart-head">
              <span>{{ metric.label }}</span>
              <button type="button" :aria-pressed="showTable" @click="showTable = !showTable">
                {{ showTable ? '查看图表' : '查看表格' }}
              </button>
            </div>
            <p v-if="seriesError" class="tt-stats__error" role="alert">
              趋势加载失败。{{ seriesError }}
            </p>
            <div v-else-if="!series" class="tt-stats__chart-loading"><VLoading /></div>
            <TrafficChart
              v-else
              :points="points"
              :metric="metric"
              :interval="interval"
              :table="showTable"
            />
          </div>
        </div>
      </VCard>

      <div v-if="range" class="tt-stats__panels">
        <BreakdownPanel
          v-for="panel in panels"
          :key="panel.id"
          :panel="panel"
          :range="range"
          :filters="filters"
          :site-key="siteKey"
          :suspended="statusLoading"
          @filter="toggleFilter"
        />
      </div>
    </template>
  </div>
</template>

<style lang="scss" scoped>
@use '../styles/tokens' as *;

.tt-stats {
  @include tokens;

  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;

  @media (max-width: 640px) {
    padding: 8px;
  }
}

.tt-stats__chart-head button {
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

.tt-stats__card {
  :deep(.tt-stats__overview) {
    padding: 0 !important;
  }
}

.tt-stats__error {
  margin: 0;
  padding: 10px 16px;
  border-bottom: 1px solid var(--tt-hairline);
  color: var(--tt-down);
  font-size: 13px;
  overflow-wrap: anywhere;
}

.tt-stats__chart {
  padding: 12px 16px 16px;
}

.tt-stats__chart-loading {
  display: grid;
  height: 260px;
  place-items: center;
}

.tt-stats__chart-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
  color: var(--tt-text-secondary);
  font-size: 13px;
  line-height: 22px;
}

.tt-stats__panels {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;

  @media (max-width: 900px) {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
