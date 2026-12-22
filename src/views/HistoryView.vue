<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  BarChart3,
  CalendarDays,
  Clock3,
  Droplets,
  Gauge,
  History,
  RefreshCw,
  Sun,
  Thermometer,
  User,
} from '@lucide/vue'
import TelemetryChart from '@/components/TelemetryChart.vue'
import { useDevicesStore } from '@/stores/devices'
import { chartValue, type MetricKey, type TelemetryHistory, type TelemetryHistoryPoint } from '@/types/contracts'
import { historyToPlotPoints } from '@/utils/chart'
import {
  METRIC_ORDER,
  displayMetricUnit,
  formatDateTime,
  formatMetricValue,
  formatShortDateTime,
  metricColor,
  metricLabel,
} from '@/utils/format'

type Interval = 'raw' | '1m' | '1h'

const devices = useDevicesStore()
const deviceId = computed(() => devices.selectedId ?? '')
const summary = computed(() => (deviceId.value ? devices.summaryFor(deviceId.value) : undefined))

const metric = ref<MetricKey>('temperature')
const interval = ref<Interval>('1m')
const rangeMs = ref(3600_000)

const rangeGroups: Record<Interval, { value: number; label: string }[]> = {
  raw: [
    { value: 15 * 60_000, label: '最近 15 分钟' },
    { value: 60 * 60_000, label: '最近 1 小时' },
    { value: 2 * 60 * 60_000, label: '最近 2 小时' },
  ],
  '1m': [
    { value: 60 * 60_000, label: '最近 1 小时' },
    { value: 6 * 60 * 60_000, label: '最近 6 小时' },
    { value: 24 * 60 * 60_000, label: '最近 24 小时' },
  ],
  '1h': [
    { value: 24 * 60 * 60_000, label: '最近 24 小时' },
    { value: 7 * 24 * 60 * 60_000, label: '最近 7 天' },
    { value: 30 * 24 * 60 * 60_000, label: '最近 30 天' },
  ],
}

const intervalOptions: { value: Interval; label: string; hint: string }[] = [
  { value: 'raw', label: '原始点', hint: '最大 2 小时' },
  { value: '1m', label: '1 分钟', hint: '最大 24 小时' },
  { value: '1h', label: '1 小时', hint: '最大 30 天' },
]

const rangeOptions = computed(() => rangeGroups[interval.value])
const metricIcons: Record<MetricKey, unknown> = {
  temperature: Thermometer,
  humidity: Droplets,
  pressure: Gauge,
  illuminance: Sun,
  presence: User,
}

watch(interval, (next) => {
  const options = rangeGroups[next]
  if (!options.some((item) => item.value === rangeMs.value)) rangeMs.value = options[0].value
})

const history = computed<TelemetryHistory | undefined>(() =>
  deviceId.value ? devices.historyFor(deviceId.value, metric.value) : undefined,
)
const busy = computed(() => Boolean(deviceId.value) && devices.historyBusy(deviceId.value, metric.value))
const historyError = computed(
  () => (deviceId.value ? devices.historyErrors[devices.historyKey(deviceId.value, metric.value)] : null),
)
const matchedHistory = computed(() =>
  history.value && history.value.interval === interval.value ? history.value : null,
)
const plotted = computed(() =>
  matchedHistory.value ? historyToPlotPoints(matchedHistory.value).length : 0,
)

const stats = computed(() => {
  const current = matchedHistory.value
  if (!current || !current.points.length) return null
  const values = current.points.map((point) => chartValue(point)).filter((item): item is number => item !== null)
  if (!values.length) return null
  const sum = values.reduce((acc, value) => acc + value, 0)
  const latest = values[values.length - 1]
  return {
    count: current.points.length,
    valid: values.length,
    min: Math.min(...values),
    max: Math.max(...values),
    avg: sum / values.length,
    latest,
  }
})

function formatStat(value: number): string {
  if (metric.value === 'presence') return `${value.toFixed(value % 1 === 0 ? 0 : 1)}%`
  return `${formatMetricValue(metric.value, Number(value.toFixed(2)))} ${displayMetricUnit(metric.value, matchedHistory.value?.unit)}`
}

function pointLabel(point: TelemetryHistoryPoint): string {
  const value = chartValue(point)
  if (value === null) return '—'
  if (metric.value === 'presence') return `${value.toFixed(1)}%`
  return `${formatMetricValue(metric.value, Number(value.toFixed(2)))} ${displayMetricUnit(metric.value, matchedHistory.value?.unit)}`
}

function pointSamples(point: TelemetryHistoryPoint): string {
  if (interval.value === 'raw') return '1 条'
  if (metric.value === 'presence') return `${point.trueCount ?? '—'} / ${point.totalCount ?? '—'}`
  return String(point.count ?? '—')
}

function pointRange(point: TelemetryHistoryPoint): string {
  if (point.min === null && point.max === null) return '—'
  if (point.min === null || point.max === null) return '—'
  return `${Number(point.min).toFixed(1)} ~ ${Number(point.max).toFixed(1)}`
}

const recentPoints = computed(() => [...(matchedHistory.value?.points ?? [])].slice(-12).reverse())

async function load() {
  if (!deviceId.value) return
  const to = new Date()
  const from = new Date(to.getTime() - rangeMs.value)
  await devices.loadHistory(deviceId.value, metric.value, interval.value, from, to)
  // no local state to update; history store is keyed by device+metric
}

function chooseMetric(next: MetricKey) {
  metric.value = next
}

function chooseInterval(next: Interval) {
  interval.value = next
}

watch([deviceId, metric, interval, rangeMs], () => {
  void load()
})

onMounted(() => {
  void devices.loadDevices()
  if (deviceId.value) void load()
})

function retry() {
  void load()
}

function describeRange(): string {
  const h = matchedHistory.value
  if (!h) return ''
  return `${formatDateTime(h.from)} — ${formatDateTime(h.to)}`
}

const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '本地时区'
</script>

<template>
  <div class="page history-page">
    <div v-if="!deviceId || !summary" class="card empty-card">
      <History :size="30" />
      <h3>还没有可查询的设备</h3>
      <p>设备接入后，可选择指标与时间范围查看聚合历史曲线。</p>
    </div>

    <template v-else>
      <div class="history-topline">
        <div>
          <p class="eyebrow">TIME SERIES EXPLORER</p>
          <h2>{{ summary.name }} · 历史曲线</h2>
        </div>
        <div class="timezone-tag"><Clock3 :size="13" /> 本地时间 · {{ timezone }}</div>
      </div>

      <section class="card filter-card">
        <div class="metric-tabs" role="tablist" aria-label="遥测指标">
          <button
            v-for="key in METRIC_ORDER"
            :key="key"
            type="button"
            role="tab"
            :aria-selected="metric === key"
            :class="{ active: metric === key }"
            :style="{ '--metric': metricColor(key) }"
            @click="chooseMetric(key)"
          >
            <component :is="metricIcons[key]" :size="16" />
            <span>{{ metricLabel(key) }}</span>
            <small v-if="devices.latestMetric(deviceId, key)">{{ formatMetricValue(key, devices.latestMetric(deviceId, key)?.value) }}</small>
          </button>
        </div>

        <div class="filter-row">
          <div class="segmented">
            <button
              v-for="item in intervalOptions"
              :key="item.value"
              type="button"
              :class="{ active: interval === item.value }"
              @click="chooseInterval(item.value)"
            >
              {{ item.label }}
              <small>{{ item.hint }}</small>
            </button>
          </div>
          <div class="range-tools">
            <label class="range-select">
              <CalendarDays :size="15" />
              <select v-model.number="rangeMs" aria-label="查询时间范围">
                <option v-for="option in rangeOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
              </select>
            </label>
            <button type="button" class="refresh-btn" :disabled="busy" @click="retry">
              <RefreshCw :size="15" :class="{ spinning: busy }" /> 刷新
            </button>
          </div>
        </div>
      </section>

      <div v-if="historyError" class="inline-note danger">
        {{ historyError }}
        <button type="button" class="link-button" @click="retry">重试</button>
      </div>

      <div class="stat-row">
        <div class="stat-item">
          <span class="stat-label">最新值</span>
          <strong class="numeric">{{ stats ? formatStat(stats.latest) : '—' }}</strong>
        </div>
        <div class="stat-item">
          <span class="stat-label">区间平均</span>
          <strong class="numeric">{{ stats ? formatStat(stats.avg) : '—' }}</strong>
        </div>
        <div class="stat-item">
          <span class="stat-label">最低 / 最高</span>
          <strong class="numeric">{{ stats ? `${formatStat(stats.min)} / ${formatStat(stats.max)}` : '—' }}</strong>
        </div>
        <div class="stat-item">
          <span class="stat-label">样本点</span>
          <strong class="numeric">{{ matchedHistory ? `${stats?.valid ?? 0} 有效 / ${matchedHistory.points.length} 桶点` : '—' }}</strong>
        </div>
      </div>

      <section class="card chart-card">
        <div class="card-head">
          <div>
            <h3 class="card-title">{{ metricLabel(metric) }} · {{ interval === 'raw' ? '原始读数' : interval === '1m' ? '每分钟均值' : '每小时均值' }}</h3>
            <p class="card-subtitle">
              {{ matchedHistory ? `${describeRange()} · 共 ${matchedHistory.points.length} 个桶点，图中展示 ${plotted} 个有效点` : '选择一个时间范围开始查询' }}
            </p>
          </div>
          <span v-if="busy" class="loading-tag"><RefreshCw :size="13" class="spinning" /> 正在查询</span>
        </div>

        <div v-if="busy && !matchedHistory" class="chart-skeleton">
          <div class="skeleton-shape"></div>
          <p>正在从服务端读取聚合数据…</p>
        </div>

        <div v-else-if="!historyError && !matchedHistory" class="chart-empty">
          <BarChart3 :size="30" />
          <p>该时间窗口还没有 {{ metricLabel(metric) }} 数据。</p>
          <span>可以尝试切换指标、扩大时间范围，或稍后刷新。</span>
        </div>

        <div v-else-if="matchedHistory && !plotted" class="chart-empty">
          <BarChart3 :size="30" />
          <p>查询成功，但范围内没有可绘制的有效点。</p>
        </div>

        <div v-else class="chart-wrap" :class="{ dim: busy }">
          <TelemetryChart v-if="matchedHistory" :history="matchedHistory" :height="348" :limit="800" />
          <p v-if="matchedHistory" class="chart-foot">
            图表按时间轴绘制本地时间；原始点数超过 800 时会按顺序分桶平均以便流畅展示，统计值始终基于完整返回结果。
            <template v-if="metric === 'presence'">人体存在曲线为每个聚合桶中“有人”的占比。</template>
          </p>
        </div>
      </section>

      <section v-if="matchedHistory && recentPoints.length" class="card points-card">
        <div class="card-head">
          <div>
            <h3 class="card-title">最近的数据点</h3>
            <p class="card-subtitle">按时间倒序展示本页已加载窗口中的最后 {{ recentPoints.length }} 个桶点。</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>时间</th>
                <th>展示值</th>
                <th v-if="interval !== 'raw'">最小 ~ 最大</th>
                <th>样本</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="point in recentPoints" :key="point.time">
                <td class="mono">{{ formatShortDateTime(point.time) }}</td>
                <td class="numeric">{{ pointLabel(point) }}</td>
                <td v-if="interval !== 'raw'" class="numeric mono">{{ pointRange(point) }}</td>
                <td class="numeric">{{ pointSamples(point) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <p class="faint sync-note">
        <Clock3 :size="13" /> 历史数据来自后端即时聚合接口，查询窗口与聚合档位遵循服务端上限；时间以浏览器本地时区展示。
      </p>
    </template>
  </div>
</template>

<style scoped>
.history-page { display: flex; flex-direction: column; gap: 16px; }
.empty-card { padding: 56px 24px; display: flex; flex-direction: column; align-items: center; gap: 10px; color: var(--muted); text-align: center; }
.empty-card h3 { margin: 0; color: var(--text); }
.empty-card p { margin: 0; font-size: 12px; }
.history-topline { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; }
.history-topline h2 { margin: 5px 0 0; font-size: 26px; letter-spacing: -0.03em; font-weight: 720; }
.timezone-tag { display: inline-flex; align-items: center; gap: 6px; font-size: 10.5px; color: var(--muted); border: 1px solid var(--line); padding: 6px 10px; border-radius: 99px; background: var(--surface-soft); }
.filter-card { padding: 18px 20px 16px; }
.metric-tabs { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
.metric-tabs button { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; border: 1px solid var(--line); border-radius: 12px; padding: 11px 12px; background: var(--surface-soft); color: var(--muted); text-align: left; }
.metric-tabs button span { font-size: 12px; font-weight: 620; color: var(--text-soft); }
.metric-tabs button small { margin-left: auto; font-size: 10px; color: var(--muted); font-variant-numeric: tabular-nums; }
.metric-tabs button.active { border-color: var(--metric); background: color-mix(in srgb, var(--metric) 9%, var(--surface)); }
.metric-tabs button.active span { color: var(--metric); }
.filter-row { display: flex; justify-content: space-between; align-items: center; gap: 14px; flex-wrap: wrap; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--line); }
.segmented { display: inline-flex; border: 1px solid var(--line); border-radius: 11px; padding: 3px; background: var(--surface-soft); gap: 2px; }
.segmented button { display: flex; flex-direction: column; align-items: flex-start; border: 0; border-radius: 8px; padding: 6px 12px; font-size: 11px; font-weight: 600; color: var(--muted); background: transparent; }
.segmented button small { font-size: 8.5px; font-weight: 400; color: var(--faint); margin-top: 2px; }
.segmented button.active { background: var(--surface); color: var(--brand-strong); box-shadow: 0 2px 8px rgba(15, 60, 48, 0.08); }
.range-tools { display: flex; gap: 9px; align-items: center; }
.range-select { display: inline-flex; align-items: center; gap: 5px; border: 1px solid var(--line); border-radius: 9px; padding: 6px 8px 6px 10px; background: var(--surface); color: var(--muted); }
.range-select select { background: transparent; border: 0; color: var(--text-soft); font: inherit; font-size: 11px; outline: none; }
.refresh-btn { border: 1px solid var(--line); border-radius: 9px; padding: 7px 11px; background: var(--surface); color: var(--muted); display: inline-flex; gap: 5px; align-items: center; font-size: 11px; }
.refresh-btn:hover:not(:disabled) { color: var(--brand-strong); border-color: var(--line-strong); }
.refresh-btn:disabled { opacity: 0.55; }
.spinning { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.stat-row { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 13px; }
.stat-item { background: var(--surface-soft); border: 1px solid var(--line); border-radius: 13px; padding: 12px 15px; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.stat-label { font-size: 10px; color: var(--muted); }
.stat-item strong { font-size: 13px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.chart-card { padding: 22px 24px 16px; }
.loading-tag { display: inline-flex; align-items: center; gap: 5px; color: var(--brand-strong); font-size: 10.5px; }
.chart-skeleton { padding: 40px 0; text-align: center; color: var(--faint); font-size: 11px; }
.skeleton-shape { height: 230px; border-radius: 14px; background: linear-gradient(90deg, var(--surface-soft), var(--surface-tint), var(--surface-soft)); margin-bottom: 14px; }
.chart-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 300px; color: var(--faint); gap: 7px; text-align: center; }
.chart-empty p { margin: 4px 0 0; color: var(--muted); font-size: 12px; }
.chart-empty span { font-size: 10.5px; }
.chart-wrap { margin-top: 10px; transition: opacity 0.16s ease; }
.chart-wrap.dim { opacity: 0.5; }
.chart-foot { margin: 3px 0 0; font-size: 9.5px; line-height: 1.65; color: var(--faint); }
.points-card { padding: 20px 24px 12px; }
.sync-note { display: inline-flex; gap: 5px; align-items: center; margin: 0; font-size: 10px; }
@media (max-width: 1000px) {
  .metric-tabs { grid-template-columns: repeat(3, 1fr); }
  .stat-row { grid-template-columns: repeat(2, 1fr); }
}
</style>
