<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useMessage } from 'naive-ui'
import { Activity, CloudSun, Droplets, Gauge, Info, RefreshCw, Sun, Thermometer, User } from '@lucide/vue'
import { useDevicesStore } from '@/stores/devices'
import type { MetricKey } from '@/types/contracts'
import {
  METRIC_ORDER,
  displayMetricUnit,
  formatDateTime,
  formatMetricValue,
  formatRelative,
  metricColor,
  metricLabel,
} from '@/utils/format'

const devices = useDevicesStore()
const message = useMessage()

const deviceId = computed(() => devices.selectedId ?? '')
const summary = computed(() => (deviceId.value ? devices.summaryFor(deviceId.value) : undefined))
const view = computed(() => (deviceId.value ? devices.viewFor(deviceId.value) : undefined))
const latest = computed(() => devices.latestFor(deviceId.value))

const iconMap: Record<MetricKey, unknown> = {
  temperature: Thermometer,
  humidity: Droplets,
  pressure: Gauge,
  illuminance: Sun,
  presence: User,
}

const metricDetail = computed(() =>
  METRIC_ORDER.map((key) => {
    const reading = latest.value.find((item) => item.metric === key)
    return {
      key,
      label: metricLabel(key),
      icon: iconMap[key],
      color: metricColor(key),
      value: reading ? formatMetricValue(key, reading.value) : '—',
      unit: reading ? displayMetricUnit(key, reading.unit) : '',
      recordedAt: reading?.recordedAt ?? null,
      receivedAt: reading?.receivedAt ?? null,
      hasData: Boolean(reading),
      insight: reading ? insightFor(key, reading.value) : '等待设备上报',
    }
  }),
)

function insightFor(metric: MetricKey, value: unknown): string {
  if (metric === 'presence') return value === true ? '检测到人体存在' : '当前未检测到人体'
  const n = Number(value)
  if (!Number.isFinite(n)) return '读数值不可用'
  if (metric === 'temperature') return n < 18 ? '体感偏凉' : n > 26 ? '体感偏暖' : '体感宜人'
  if (metric === 'humidity') return n < 35 ? '空气偏干' : n > 65 ? '空气偏湿' : '湿度适中'
  if (metric === 'illuminance') return n < 50 ? '环境偏暗' : n > 500 ? '光照充足' : '光照适中'
  if (metric === 'pressure') return n < 1000 ? '低于标准大气压' : n > 1025 ? '高于标准大气压' : '接近标准大气压'
  return ''
}

onMounted(() => {
  void devices.loadDevices()
})

async function refresh() {
  if (!deviceId.value) return
  await devices.loadDetail(deviceId.value)
  if (devices.detailErrors[deviceId.value]) message.error(devices.detailErrors[deviceId.value] ?? '刷新失败')
  else message.success('环境读数已刷新')
}

const config = computed(() => view.value?.config)
</script>

<template>
  <div class="page environment-page">
    <div v-if="!deviceId || !summary" class="card empty-card">
      <CloudSun :size="30" />
      <h3>暂无可观测设备</h3>
      <p>接入环境节点后，这里会展示最新的五项环境读数。</p>
    </div>

    <template v-else>
      <section class="env-intro">
        <div>
          <p class="eyebrow"><span class="soft-dot"></span> ENVIRONMENT SNAPSHOT</p>
          <h2>{{ summary.name }} 的环境此刻</h2>
          <p class="intro-note">
            温度、湿度、气压、光照与人体存在均由设备实时上报。
            <template v-if="latest.length">最近一批数据 {{ formatRelative(latest[0]?.receivedAt) }} 到达。</template>
            <template v-else>尚未收到任何遥测读数。</template>
          </p>
        </div>
        <div class="intro-actions">
          <span class="tone-pill" :class="summary.online ? 'tone-success' : 'tone-neutral'">
            <span class="dot"></span>{{ summary.online ? '设备在线' : '设备离线' }}
          </span>
          <button type="button" class="refresh-btn" :disabled="devices.detailLoading[deviceId]" @click="refresh">
            <RefreshCw :size="15" /> 刷新
          </button>
        </div>
      </section>

      <div v-if="devices.detailErrors[deviceId]" class="inline-note danger">{{ devices.detailErrors[deviceId] }}</div>

      <div v-if="!latest.length && devices.detailLoading[deviceId]" class="card empty-card">
        <p>正在读取最新遥测…</p>
      </div>

      <section v-else class="env-grid">
        <article
          v-for="item in metricDetail"
          :key="item.key"
          class="env-card"
          :class="{ missing: !item.hasData }"
          :style="{ '--metric': item.color }"
        >
          <div class="env-card-top">
            <div>
              <p class="env-label">{{ item.label }}</p>
              <p class="env-code mono">{{ item.key }}</p>
            </div>
            <span class="env-icon"><component :is="item.icon" :size="20" :stroke-width="1.7" /></span>
          </div>
          <div class="env-value numeric">
            {{ item.value }}<small v-if="item.hasData">{{ item.unit }}</small>
          </div>
          <div class="env-insight">
            <span class="insight-dot"></span>{{ item.insight }}
          </div>
          <div class="env-meta">
            <span>记录 {{ item.recordedAt ? formatRelative(item.recordedAt) : '—' }}</span>
            <span v-if="item.receivedAt">接收 {{ formatRelative(item.receivedAt) }}</span>
          </div>
          <p class="env-abs mono" v-if="item.recordedAt">{{ formatDateTime(item.recordedAt) }}</p>
        </article>
      </section>

      <p class="insight-note">
        <Info :size="14" />
        读数解读仅为界面中的便捷提示，不代表设备或后端发出的告警；原始数值以设备上报为准。
      </p>

      <section class="card source-card">
        <div class="card-head">
          <div>
            <h3 class="card-title">设备配置与数据新鲜度</h3>
            <p class="card-subtitle">采样周期来自服务端保存的设备配置，版本号可用于确认下发结果。</p>
          </div>
          <span class="source-mark"><Activity :size="18" /></span>
        </div>
        <div class="source-grid" v-if="config">
          <div><span>遥测上报周期</span><strong class="numeric">{{ config.telemetryIntervalMs }} ms</strong></div>
          <div><span>心跳周期</span><strong class="numeric">{{ config.heartbeatIntervalMs }} ms</strong></div>
          <div><span>配置版本</span><strong class="mono">v{{ config.configVersion }} → {{ config.appliedVersion == null ? '待确认' : `v${config.appliedVersion}` }}</strong></div>
          <div><span>最近状态上报</span><strong>{{ formatDateTime(summary.stateReportedAt) }}</strong></div>
          <div><span>设备可用性</span><strong>{{ summary.availability }}</strong></div>
          <div><span>状态快照接收</span><strong>{{ formatDateTime(view?.stateReceivedAt) }}</strong></div>
        </div>
        <p class="source-foot">
          <Info :size="13" /> 当前设备能力 {{ view?.capabilities.filter((item) => item.enabled).length ?? 0 }} 项启用；
          历史曲线可在「历史数据」页查看。
        </p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.environment-page { display: flex; flex-direction: column; gap: 18px; }
.empty-card { padding: 56px 24px; display: flex; flex-direction: column; align-items: center; gap: 10px; color: var(--muted); text-align: center; }
.empty-card h3 { margin: 0; color: var(--text); }
.empty-card p { margin: 0; font-size: 12px; }
.env-intro { display: flex; justify-content: space-between; align-items: flex-end; gap: 20px; flex-wrap: wrap; }
.soft-dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: var(--brand); margin-right: 6px; }
.env-intro h2 { margin: 6px 0 0; font-size: 27px; letter-spacing: -0.03em; font-weight: 720; }
.intro-note { margin: 9px 0 0; font-size: 12px; color: var(--muted); max-width: 620px; line-height: 1.7; }
.intro-actions { display: flex; align-items: center; gap: 10px; }
.refresh-btn { border: 1px solid var(--line); border-radius: 9px; padding: 6px 11px; background: var(--surface); color: var(--muted); display: inline-flex; gap: 5px; align-items: center; font-size: 11px; }
.refresh-btn:hover { color: var(--brand-strong); border-color: var(--line-strong); }
.env-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.env-card { position: relative; overflow: hidden; background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-md); padding: 21px 22px 17px; box-shadow: var(--shadow-card); }
.env-card::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--metric); opacity: 0.7; }
.env-card.missing { opacity: 0.6; }
.env-card-top { display: flex; justify-content: space-between; align-items: flex-start; }
.env-label { margin: 0; font-size: 13px; font-weight: 650; }
.env-code { margin: 3px 0 0; font-size: 9px; color: var(--faint); letter-spacing: 0.03em; }
.env-icon { width: 37px; height: 37px; display: grid; place-items: center; border-radius: 12px; color: var(--metric); background: var(--surface-soft); }
.env-value { margin: 15px 0 6px; font-size: 38px; font-weight: 700; line-height: 1.2; letter-spacing: -0.045em; color: var(--text); }
.env-value small { font-size: 12px; font-weight: 500; color: var(--muted); margin-left: 5px; letter-spacing: 0; }
.env-insight { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: var(--text-soft); font-weight: 550; }
.insight-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--metric); }
.env-meta { margin-top: 13px; padding-top: 11px; border-top: 1px solid var(--line); display: flex; gap: 12px; flex-wrap: wrap; font-size: 10px; color: var(--muted); }
.env-abs { margin: 4px 0 0; font-size: 9.5px; color: var(--faint); }
.insight-note { margin: -4px 0 0; display: flex; gap: 6px; align-items: flex-start; color: var(--faint); font-size: 10.5px; line-height: 1.6; }
.source-card { padding: 23px 25px; }
.source-mark { color: var(--brand-strong); }
.source-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px 22px; margin-top: 18px; }
.source-grid div { display: flex; flex-direction: column; gap: 4px; }
.source-grid span { color: var(--muted); font-size: 10.5px; }
.source-grid strong { font-weight: 600; font-size: 12px; }
.source-foot { margin: 17px 0 0; padding-top: 12px; border-top: 1px solid var(--line); display: flex; gap: 5px; align-items: center; color: var(--faint); font-size: 10px; }
@media (max-width: 1100px) {
  .env-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 720px) {
  .env-grid, .source-grid { grid-template-columns: 1fr; }
}
</style>
