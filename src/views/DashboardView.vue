<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useMessage } from 'naive-ui'
import {
  Activity,
  BellRing,
  Bot,
  CircleCheck,
  CircleX,
  Clock3,
  Cpu,
  Fan,
  Gauge,
  Monitor,
  RefreshCw,
  Thermometer,
  Droplets,
  Sun,
  User,
  Lightbulb,
  ArrowUpRight,
  ShieldCheck,
  SlidersHorizontal,
  TriangleAlert,
} from '@lucide/vue'
import { useDevicesStore } from '@/stores/devices'
import { useAutomationStore } from '@/stores/automation'
import { friendlyError } from '@/services/http'
import { hasCapability, type MetricKey } from '@/types/contracts'
import {
  availabilityLabel,
  availabilityTone,
  commandStatusDetail,
  commandStatusLabel,
  commandStatusTone,
  describeCommand,
  displayMetricUnit,
  eventTypeLabel,
  formatClock,
  formatDateTime,
  formatMetricValue,
  formatRelative,
  metricLabel,
  severityLabel,
  severityTone,
} from '@/utils/format'

const devices = useDevicesStore()
const automation = useAutomationStore()
const router = useRouter()
const message = useMessage()

const deviceId = computed(() => devices.selectedId ?? '')
const summary = computed(() => (deviceId.value ? devices.summaryFor(deviceId.value) : undefined))
const view = computed(() => (deviceId.value ? devices.viewFor(deviceId.value) : undefined))
const state = computed(() => view.value?.state ?? null)
const online = computed(() => Boolean(summary.value?.online))
const noDevice = computed(() => !devices.loadingDevices && !devices.devices.length)

const metricTiles: { key: MetricKey; icon: unknown }[] = [
  { key: 'temperature', icon: Thermometer },
  { key: 'humidity', icon: Droplets },
  { key: 'illuminance', icon: Sun },
  { key: 'pressure', icon: Gauge },
  { key: 'presence', icon: User },
]

const latestTiles = computed(() =>
  metricTiles.map((tile) => {
    const latest = devices.latestMetric(deviceId.value, tile.key)
    return {
      ...tile,
      label: metricLabel(tile.key),
      value: latest ? formatMetricValue(tile.key, latest.value) : '—',
      unit: latest && tile.key !== 'presence' ? displayMetricUnit(tile.key, latest.unit) : '',
      recordedAt: latest?.recordedAt ?? null,
      present: Boolean(latest),
    }
  }),
)

const events = computed(() => devices.eventsFor(deviceId.value).slice(0, 4))
const commands = computed(() => devices.commandsFor(deviceId.value).slice(0, 4))
const enabledRules = computed(() => automation.rules.filter((rule) => rule.enabled).length)

const mode = computed(() => state.value?.mode ?? 'automatic')
const busyKey = ref('')

function can(component: string, action: string): boolean {
  return hasCapability(view.value, component, action)
}

function friendlyCommandError(error: unknown): string {
  return friendlyError(error)
}

onMounted(() => {
  void devices.loadDevices()
  if (automation.rulesLoaded === false && !automation.rulesLoading) void automation.loadRules()
})

async function refresh() {
  await devices.loadDevices()
  if (devices.deviceListError) message.error(devices.deviceListError)
  else message.success('设备快照已刷新')
}

async function togglePower(
  key: string,
  component: string,
  action: string,
  value: boolean,
) {
  if (!deviceId.value || !online.value || !state.value) return
  busyKey.value = key
  try {
    await devices.sendCommand({ deviceId: deviceId.value, component, action, params: { value } })
    message.success(value ? '已提交开启指令，等待设备回报' : '已提交关闭指令，等待设备回报')
  } catch (caught) {
    message.error(friendlyCommandError(caught))
  } finally {
    busyKey.value = ''
  }
}

async function switchMode(target: 'automatic' | 'manual') {
  if (!deviceId.value || !online.value || mode.value === target) return
  busyKey.value = 'mode'
  try {
    await devices.sendCommand({
      deviceId: deviceId.value,
      component: 'device',
      action: 'setMode',
      params: { value: target },
    })
    message.success(target === 'manual' ? '已提交切换为手动模式' : '已提交切换为自动模式')
  } catch (caught) {
    message.error(friendlyCommandError(caught))
  } finally {
    busyKey.value = ''
  }
}
</script>

<template>
  <div class="page dashboard-page">
    <div v-if="devices.deviceListError" class="inline-note danger">
      <TriangleAlert :size="15" />
      <span>{{ devices.deviceListError }}</span>
      <button class="link-button" type="button" @click="refresh">重试</button>
    </div>

    <div v-if="devices.loadingDevices && !devices.devices.length" class="card skeleton-card">
      <div class="skeleton-line w-40"></div>
      <div class="skeleton-line w-70"></div>
      <div class="skeleton-line w-55"></div>
    </div>

    <div v-else-if="noDevice" class="card empty-device">
      <div class="empty-mark"><Cpu :size="28" /></div>
      <h3>还没有可用的设备</h3>
      <p>输入设备标签上的 SN 完成绑定，绑定后的环境节点会自动出现在这里。</p>
      <div class="empty-actions">
        <n-button type="primary" @click="devices.openBindingDialog()">绑定设备</n-button>
        <n-button :loading="devices.loadingDevices" @click="refresh">重新加载设备</n-button>
      </div>
    </div>

    <template v-else-if="summary">
      <!-- Hero -->
      <section class="dash-hero">
        <div class="hero-orb orb-a"></div>
        <div class="hero-orb orb-b"></div>
        <div class="dash-hero-main">
          <p class="hero-eyebrow"><span class="live-dot" :class="{ off: !online }"></span> LIVE · {{ summary.deviceId }}</p>
          <h2>{{ summary.name }}，<br /><span>此刻的空间状态。</span></h2>
          <p class="hero-note">
            {{ online ? '节点在线，遥测与事件正在持续汇入。' : '节点当前不在线，以下为最近一次已知快照。' }}
          </p>
          <div class="hero-chips">
            <span class="hero-chip"><Activity :size="13" /> {{ availabilityLabel(summary.availability) }}</span>
            <span class="hero-chip"><Clock3 :size="13" /> 上报于 {{ formatRelative(summary.lastSeenAt) }}</span>
            <span class="hero-chip"><Bot :size="13" /> 启用规则 {{ enabledRules }} 条</span>
          </div>
        </div>
        <div class="dash-hero-side">
          <div class="hero-side-top">
            <span class="tone-pill" :class="`tone-${availabilityTone(summary.availability)}`">
              <span class="dot"></span>{{ availabilityLabel(summary.availability) }}
            </span>
            <button type="button" class="hero-refresh" :disabled="devices.loadingDevices" @click="refresh">
              <RefreshCw :size="15" :class="{ spinning: devices.loadingDevices }" />
            </button>
          </div>
          <dl class="hero-facts">
            <div><dt>设备 SN</dt><dd class="mono">{{ summary.sn || '—' }}</dd></div>
            <div><dt>设备型号</dt><dd>{{ summary.model || '—' }}</dd></div>
            <div><dt>固件版本</dt><dd class="mono">{{ summary.firmwareVersion || '—' }}</dd></div>
            <div><dt>配置版本</dt><dd class="mono">v{{ summary.configVersion }} → {{ summary.appliedVersion == null ? '待确认' : `v${summary.appliedVersion}` }}</dd></div>
            <div><dt>自动化版本</dt><dd class="mono">v{{ summary.automationVersion }} → {{ summary.automationAppliedVersion == null ? '待确认' : `v${summary.automationAppliedVersion}` }}</dd></div>
          </dl>
        </div>
      </section>

      <!-- Metrics -->
      <section class="metric-strip">
        <article v-for="tile in latestTiles" :key="tile.key" class="metric-tile" :class="{ empty: !tile.present }">
          <div class="metric-top">
            <span class="metric-label">{{ tile.label }}</span>
            <span class="metric-icon"><component :is="tile.icon" :size="17" :stroke-width="1.7" /></span>
          </div>
          <div class="metric-value numeric">
            {{ tile.value }}<small v-if="tile.unit">{{ tile.unit }}</small>
          </div>
          <p class="metric-foot">{{ tile.recordedAt ? `记录于 ${formatRelative(tile.recordedAt)}` : '等待首次上报' }}</p>
        </article>
      </section>

      <div class="dash-columns">
        <!-- Quick control -->
        <section class="card quick-card">
          <div class="card-head">
            <div>
              <h3 class="card-title">快捷控制</h3>
              <p class="card-subtitle">指令仅提交到设备，最终状态以设备回报为准。</p>
            </div>
            <button type="button" class="link-button row" @click="router.push('/control')">
              <SlidersHorizontal :size="14" /> 全部控制
            </button>
          </div>

          <div v-if="!online" class="inline-note warn control-offline">
            <TriangleAlert :size="15" /> 设备离线时无法下发控制指令。
          </div>
          <div v-if="!state" class="inline-note warn control-offline">
            <TriangleAlert :size="15" /> 尚未收到设备状态，控制面板暂不可用。
          </div>

          <div class="quick-grid">
            <button
              v-if="can('fan', 'setPower')"
              type="button"
              class="quick-tile"
              :class="{ on: state?.fanPower, loading: busyKey === 'fan' }"
              :disabled="!online || !state || devices.commandSubmitting"
              @click="togglePower('fan', 'fan', 'setPower', !state?.fanPower)"
            >
              <span class="quick-icon"><Fan :size="20" /></span>
              <span class="quick-text"><strong>风扇</strong><small>{{ state?.fanPower ? '运行中' : '已关闭' }}</small></span>
              <span class="quick-state">{{ state?.fanPower ? 'ON' : 'OFF' }}</span>
            </button>

            <button
              v-if="can('ambient_light', 'setPower')"
              type="button"
              class="quick-tile"
              :class="{ on: state?.lightPower, loading: busyKey === 'light' }"
              :disabled="!online || !state || devices.commandSubmitting"
              @click="togglePower('light', 'ambient_light', 'setPower', !state?.lightPower)"
            >
              <span class="quick-icon"><Lightbulb :size="20" /></span>
              <span class="quick-text"><strong>氛围灯</strong><small>亮度 {{ state?.lightBrightness ?? 0 }}%</small></span>
              <span class="quick-state">{{ state?.lightPower ? 'ON' : 'OFF' }}</span>
            </button>

            <button
              v-if="can('buzzer', 'setPower')"
              type="button"
              class="quick-tile"
              :class="{ on: state?.buzzerPower, loading: busyKey === 'buzzer' }"
              :disabled="!online || !state || devices.commandSubmitting"
              @click="togglePower('buzzer', 'buzzer', 'setPower', !state?.buzzerPower)"
            >
              <span class="quick-icon"><BellRing :size="20" /></span>
              <span class="quick-text"><strong>蜂鸣器</strong><small>{{ state?.buzzerPower ? '鸣响中' : '已关闭' }}</small></span>
              <span class="quick-state">{{ state?.buzzerPower ? 'ON' : 'OFF' }}</span>
            </button>

            <button
              v-if="can('display', 'setPower')"
              type="button"
              class="quick-tile"
              :class="{ on: state?.displayPower, loading: busyKey === 'display' }"
              :disabled="!online || !state || devices.commandSubmitting"
              @click="togglePower('display', 'display', 'setPower', !state?.displayPower)"
            >
              <span class="quick-icon"><Monitor :size="20" /></span>
              <span class="quick-text"><strong>OLED 屏</strong><small>{{ state?.displayPower ? '已点亮' : '已熄灭' }}</small></span>
              <span class="quick-state">{{ state?.displayPower ? 'ON' : 'OFF' }}</span>
            </button>
          </div>

          <div v-if="can('device', 'setMode')" class="mode-row">
            <div>
              <p class="mode-title">运行模式</p>
              <p class="mode-hint">{{ mode === 'automatic' ? '自动模式：接受自动化规则驱动' : '手动模式：仅响应手动下发的指令' }}</p>
            </div>
            <div class="segmented" role="group" aria-label="运行模式">
              <button
                type="button"
                :class="{ active: mode === 'automatic' }"
                :disabled="!online || devices.commandSubmitting || busyKey === 'mode'"
                @click="switchMode('automatic')"
              >自动</button>
              <button
                type="button"
                :class="{ active: mode === 'manual' }"
                :disabled="!online || devices.commandSubmitting || busyKey === 'mode'"
                @click="switchMode('manual')"
              >手动</button>
            </div>
          </div>
          <p v-if="!can('device', 'setMode') && view" class="mode-unavailable">当前设备能力清单未启用运行模式切换。</p>
        </section>

        <!-- Device / connection info -->
        <section class="card health-card">
          <div class="card-head">
            <div>
              <h3 class="card-title">连接健康度</h3>
              <p class="card-subtitle">这里的每个时间都来自服务端记录。</p>
            </div>
            <span class="health-ok" :class="{ bad: !online }"><component :is="online ? CircleCheck : CircleX" :size="16" /></span>
          </div>
          <ul class="health-list">
            <li><span>可用性</span><strong>{{ availabilityLabel(summary.availability) }}</strong></li>
            <li><span>最近在线</span><strong>{{ formatDateTime(summary.lastSeenAt) }}</strong></li>
            <li><span>状态上报</span><strong>{{ formatDateTime(summary.stateReportedAt) }}</strong></li>
            <li><span>可用性变化</span><strong>{{ formatDateTime(summary.availabilityChangedAt) }}</strong></li>
          </ul>
          <div class="health-foot">
            <ShieldCheck :size="14" />
            <span>凭据保存在本机，业务权限由服务端校验</span>
          </div>
        </section>
      </div>

      <div class="dash-lower">
        <section class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">最近事件</h3>
              <p class="card-subtitle">设备主动上报的最新状态与诊断信息。</p>
            </div>
            <span class="faint tiny">{{ events.length }} / 30</span>
          </div>
          <div v-if="!events.length" class="soft-empty">暂时没有事件记录。</div>
          <ul v-else class="event-list">
            <li v-for="event in events" :key="event.eventId">
              <span class="event-dot" :class="`tone-${severityTone(event.severity)}`"></span>
              <div class="event-body">
                <div class="event-line">
                  <span class="event-type">{{ eventTypeLabel(event.eventType) }}</span>
                  <span class="mini-pill" :class="`tone-${severityTone(event.severity)}`">{{ severityLabel(event.severity) }}</span>
                </div>
                <p class="event-time">{{ formatDateTime(event.occurredAt) }}</p>
              </div>
            </li>
          </ul>
        </section>

        <section class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">最近指令</h3>
              <p class="card-subtitle">已受理不等于已完成，以最终回执为准。</p>
            </div>
            <span class="faint tiny">最新 {{ commands.length }} 条</span>
          </div>
          <div v-if="!commands.length" class="soft-empty">还没有控制指令。</div>
          <ul v-else class="command-list">
            <li v-for="command in commands" :key="command.commandId">
              <div class="command-line">
                <span class="command-desc truncate">{{ describeCommand(command) || `${command.component}.${command.action}` }}</span>
                <span class="tone-pill" :class="`tone-${commandStatusTone(command.status)}`">
                  <span class="dot"></span>{{ commandStatusLabel(command.status) }}
                </span>
              </div>
              <p class="command-meta">
                {{ formatClock(command.createdAt, true) }} · {{ command.source }}
                <template v-if="command.errorMessage || command.errorCode">
                  · {{ commandStatusDetail(command.status, command.errorCode, command.errorMessage) }}
                </template>
              </p>
            </li>
          </ul>
          <button type="button" class="link-button row see-all" @click="router.push('/control')">
            查看控制台 <ArrowUpRight :size="13" />
          </button>
        </section>
      </div>
    </template>

    <div v-else-if="devices.loadingDevices" class="card skeleton-card">
      <div class="skeleton-line w-40"></div>
      <div class="skeleton-line w-70"></div>
      <div class="skeleton-line w-55"></div>
    </div>
  </div>
</template>

<style scoped>
.dashboard-page {
  --hero-ink: #ecfff7;
}
.skeleton-card {
  padding: 32px;
  display: grid;
  gap: 12px;
}
.skeleton-line {
  height: 16px;
  border-radius: 99px;
  background: linear-gradient(90deg, var(--surface-soft), var(--surface-tint), var(--surface-soft));
}
.w-40 { width: 40%; }
.w-70 { width: 70%; }
.w-55 { width: 55%; }
.empty-device {
  padding: 72px 24px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  text-align: center;
}
.empty-device h3 { margin: 4px 0 0; font-size: 20px; }
.empty-device p { color: var(--muted); margin: 0 0 8px; font-size: 13px; }
.empty-actions { display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; }
.empty-mark {
  width: 64px;
  height: 64px;
  border-radius: 20px;
  display: grid;
  place-items: center;
  background: var(--brand-soft);
  color: var(--brand-strong);
}
.dash-hero {
  position: relative;
  overflow: hidden;
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(260px, 0.8fr);
  gap: 30px;
  padding: 32px 34px;
  border-radius: var(--radius-lg);
  color: var(--hero-ink);
  background:
    radial-gradient(640px 360px at 93% 15%, rgba(107, 234, 195, 0.19), transparent 62%),
    linear-gradient(135deg, var(--hero-from), var(--hero-to));
  box-shadow: 0 22px 50px rgba(13, 76, 62, 0.2);
}
.dash-hero::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-image: radial-gradient(rgba(255, 255, 255, 0.28) 0.7px, transparent 0.7px);
  background-size: 19px 19px;
  opacity: 0.22;
  mask-image: linear-gradient(110deg, transparent 30%, black);
}
.hero-orb { position: absolute; border-radius: 50%; border: 1px solid rgba(199, 248, 232, 0.12); pointer-events: none; }
.orb-a { width: 280px; height: 280px; right: -50px; top: -140px; }
.orb-b { width: 420px; height: 420px; right: -110px; top: -210px; }
.dash-hero-main, .dash-hero-side { position: relative; z-index: 1; }
.hero-eyebrow {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 10px;
  letter-spacing: 0.18em;
  color: rgba(215, 250, 238, 0.58);
  font-weight: 700;
}
.live-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #82efa7;
  box-shadow: 0 0 0 4px rgba(130, 239, 167, 0.13);
}
.live-dot.off { background: #c9b894; box-shadow: 0 0 0 4px rgba(201, 184, 148, 0.13); }
.dash-hero h2 {
  margin: 16px 0 0;
  font-size: clamp(27px, 2.55vw, 38px);
  line-height: 1.32;
  font-weight: 720;
  letter-spacing: -0.035em;
}
.dash-hero h2 span { color: #99ebd0; }
.hero-note { font-size: 12.5px; color: rgba(224, 250, 240, 0.66); margin: 12px 0 0; }
.hero-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 22px; }
.hero-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 10.5px;
  border: 1px solid rgba(208, 246, 234, 0.15);
  border-radius: 999px;
  padding: 6px 10px;
  background: rgba(2, 26, 20, 0.14);
  color: rgba(238, 255, 248, 0.8);
}
.dash-hero-side {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 14px;
  border-left: 1px solid rgba(195, 244, 228, 0.13);
  padding-left: 26px;
}
.hero-side-top { display: flex; align-items: center; justify-content: space-between; }
.hero-refresh {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1px solid rgba(212, 246, 234, 0.18);
  color: inherit;
  background: transparent;
}
.hero-refresh:hover { background: rgba(255, 255, 255, 0.09); }
.spinning { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.hero-facts { margin: 0; display: grid; gap: 9px; }
.hero-facts div { display: flex; justify-content: space-between; gap: 12px; font-size: 11px; }
.hero-facts dt { color: rgba(213, 244, 233, 0.48); }
.hero-facts dd { margin: 0; color: rgba(237, 255, 247, 0.83); }
.hero-facts dd.mono { font-size: 10.5px; }
.metric-strip { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 14px; }
.metric-tile {
  padding: 17px 18px 15px;
  border-radius: var(--radius-md);
  border: 1px solid var(--line);
  background: var(--surface);
  box-shadow: var(--shadow-card);
}
.metric-tile.empty { opacity: 0.7; }
.metric-top { display: flex; align-items: center; justify-content: space-between; color: var(--muted); font-size: 11.5px; font-weight: 560; }
.metric-icon { width: 28px; height: 28px; border-radius: 9px; background: var(--brand-soft); color: var(--brand-strong); display: grid; place-items: center; }
.metric-value { margin-top: 10px; font-size: 28px; font-weight: 700; letter-spacing: -0.045em; color: var(--text); line-height: 1.15; white-space: nowrap; }
.metric-value small { font-size: 11px; font-weight: 500; margin-left: 4px; color: var(--muted); letter-spacing: 0; }
.metric-foot { font-size: 10px; color: var(--faint); margin: 6px 0 0; }
.dash-columns { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(270px, 0.75fr); gap: 18px; }
.quick-card { padding: 24px 26px; }
.control-offline { margin-bottom: 14px; }
.quick-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.quick-tile {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 15px;
  padding: 13px 14px;
  background: var(--surface-soft);
  text-align: left;
  color: var(--text);
  transition: border-color 0.16s ease, background 0.16s ease, transform 0.16s ease;
}
.quick-tile:hover:not(:disabled) { border-color: var(--line-strong); transform: translateY(-1px); }
.quick-tile:disabled { opacity: 0.48; cursor: not-allowed; }
.quick-tile.on { background: var(--brand-soft); border-color: rgba(15, 148, 122, 0.25); }
.quick-icon { width: 38px; height: 38px; border-radius: 12px; background: var(--surface); color: var(--muted); display: grid; place-items: center; flex: 0 0 auto; }
.quick-tile.on .quick-icon { color: var(--brand-strong); background: var(--surface); }
.quick-text { display: flex; flex: 1; flex-direction: column; gap: 3px; min-width: 0; }
.quick-text strong { font-size: 12.5px; font-weight: 650; }
.quick-text small { font-size: 10.5px; color: var(--muted); }
.quick-state { font-size: 9px; letter-spacing: 0.12em; font-weight: 700; color: var(--faint); }
.quick-tile.on .quick-state { color: var(--brand-strong); }
.mode-row { margin-top: 18px; border-top: 1px solid var(--line); padding-top: 16px; display: flex; gap: 20px; align-items: center; justify-content: space-between; }
.mode-title { margin: 0 0 3px; font-size: 12.5px; font-weight: 650; }
.mode-hint { margin: 0; color: var(--muted); font-size: 10.5px; }
.mode-unavailable { font-size: 10.5px; color: var(--faint); margin: 15px 0 0; border-top: 1px solid var(--line); padding-top: 13px; }
.segmented { flex: 0 0 auto; display: inline-flex; padding: 3px; gap: 2px; border-radius: 10px; background: var(--surface-soft); border: 1px solid var(--line); }
.segmented button { border: 0; border-radius: 7px; background: transparent; color: var(--muted); font-size: 11px; font-weight: 600; padding: 5px 13px; }
.segmented button.active { background: var(--surface); color: var(--brand-strong); box-shadow: 0 2px 8px rgba(15, 60, 48, 0.08); }
.segmented button:disabled { opacity: 0.45; }
.health-card { padding: 24px 24px 18px; display: flex; flex-direction: column; }
.health-ok { color: var(--brand-strong); }
.health-ok.bad { color: var(--danger); }
.health-list { list-style: none; padding: 0; margin: 18px 0 18px; display: grid; gap: 11px; }
.health-list li { display: flex; justify-content: space-between; gap: 12px; font-size: 11px; }
.health-list span { color: var(--muted); }
.health-list strong { font-weight: 550; color: var(--text-soft); font-variant-numeric: tabular-nums; font-size: 10.5px; text-align: right; }
.health-foot { margin-top: auto; padding-top: 13px; border-top: 1px solid var(--line); display: flex; gap: 6px; align-items: center; color: var(--faint); font-size: 10px; line-height: 1.5; }
.dash-lower { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
.dash-lower > .card { padding: 22px 24px; }
.soft-empty { padding: 24px 0 8px; color: var(--faint); font-size: 11.5px; text-align: center; }
.event-list, .command-list { list-style: none; padding: 0; margin: 14px 0 0; display: grid; gap: 0; }
.event-list li { display: flex; gap: 10px; padding: 11px 0; border-top: 1px solid var(--line); align-items: flex-start; }
.event-list li:first-child { border-top: 0; }
.event-dot { width: 7px; height: 7px; border-radius: 50%; margin-top: 5px; flex: 0 0 auto; background: var(--muted); }
.event-dot.tone-success { background: var(--brand); }
.event-dot.tone-warning { background: var(--amber); }
.event-dot.tone-error { background: var(--danger); }
.event-dot.tone-info { background: var(--info); }
.event-body { flex: 1; min-width: 0; }
.event-line { display: flex; justify-content: space-between; gap: 10px; align-items: center; }
.event-type { font-size: 12px; font-weight: 600; }
.event-time { margin: 3px 0 0; color: var(--faint); font-size: 10px; font-variant-numeric: tabular-nums; }
.mini-pill { padding: 2px 7px; border-radius: 99px; font-size: 9.5px; background: var(--surface-soft); color: var(--muted); white-space: nowrap; }
.mini-pill.tone-success { background: var(--brand-soft); color: var(--brand-strong); }
.mini-pill.tone-warning { background: var(--amber-soft); color: var(--amber); }
.mini-pill.tone-error { background: var(--danger-soft); color: var(--danger); }
.mini-pill.tone-info { background: var(--info-soft); color: var(--info); }
.command-list li { padding: 10px 0; border-top: 1px solid var(--line); }
.command-list li:first-child { border-top: 0; }
.command-line { display: flex; gap: 12px; align-items: center; justify-content: space-between; }
.command-desc { font-size: 12px; font-weight: 550; }
.command-meta { color: var(--faint); font-size: 10px; margin: 4px 0 0; }
.see-all { margin-top: 13px; font-size: 11px; }
.tiny { font-size: 10px; }
@media (max-width: 1180px) {
  .metric-strip { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .dash-columns { grid-template-columns: 1fr; }
  .dash-lower { grid-template-columns: 1fr; }
}
@media (max-width: 900px) {
  .dash-hero { grid-template-columns: 1fr; }
  .dash-hero-side { border-left: 0; border-top: 1px solid rgba(195, 244, 228, 0.13); padding: 16px 0 0; }
}
</style>
