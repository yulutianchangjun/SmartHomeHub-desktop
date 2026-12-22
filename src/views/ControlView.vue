<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useMessage } from 'naive-ui'
import {
  BellRing,
  Check,
  CircleCheck,
  CircleX,
  Fan,
  Lightbulb,
  Monitor,
  Palette,
  Power,
  RefreshCw,
  SlidersHorizontal,
  TriangleAlert,
} from '@lucide/vue'
import { useDevicesStore } from '@/stores/devices'
import { friendlyError } from '@/services/http'
import { hasCapability } from '@/types/contracts'
import { hexToRgb, rgbToHex } from '@/utils/automation'
import {
  commandStatusDetail,
  commandStatusLabel,
  commandStatusTone,
  describeCommand,
  formatDateTime,
  formatDurationFromMs,
} from '@/utils/format'

const devices = useDevicesStore()
const message = useMessage()

const deviceId = computed(() => devices.selectedId ?? '')
const view = computed(() => devices.viewFor(deviceId.value))
const summary = computed(() => (deviceId.value ? devices.summaryFor(deviceId.value) : undefined))
const state = computed(() => view.value?.state ?? null)
const online = computed(() => Boolean(summary.value?.online))
const commands = computed(() => devices.commandsFor(deviceId.value))
const filteredCommands = computed(() =>
  statusFilter.value === 'all' ? commands.value : commands.value.filter((item) => item.status === statusFilter.value),
)
const statusFilter = ref('all')

const pending = ref('')
const brightness = ref(50)
const color = ref('#ffd166')
const colorDirty = ref(false)

watch(
  state,
  (value) => {
    if (value) {
      brightness.value = value.lightBrightness
      if (!colorDirty.value) color.value = rgbToHex(value.lightR, value.lightG, value.lightB)
    }
  },
  { immediate: true },
)

const statusOptions = [
  { label: '全部状态', value: 'all' },
  { label: '等待发布', value: 'CREATED' },
  { label: '已发布', value: 'PUBLISHED' },
  { label: '设备已接受', value: 'ACKED' },
  { label: '执行中', value: 'EXECUTING' },
  { label: '成功', value: 'SUCCEEDED' },
  { label: '失败', value: 'FAILED' },
  { label: '超时', value: 'TIMEOUT' },
]

const colorPresets = [
  { name: '暖金', value: '#ffd166' },
  { name: '湖绿', value: '#34d3b1' },
  { name: '天蓝', value: '#5ab8ff' },
  { name: '暮紫', value: '#9d8cff' },
  { name: '绯红', value: '#ff7272' },
  { name: '月白', value: '#f6f3e8' },
]

function can(component: string, action: string): boolean {
  return hasCapability(view.value, component, action)
}

function available(): boolean {
  return deviceId.value !== '' && online.value && Boolean(state.value) && !devices.commandSubmitting
}

onMounted(() => {
  void devices.loadDevices()
})

async function refresh() {
  if (!deviceId.value) return
  await devices.loadDetail(deviceId.value)
  if (devices.detailErrors[deviceId.value]) message.error(devices.detailErrors[deviceId.value] ?? '刷新失败')
  else message.success('设备状态已刷新')
}

async function command(key: string, component: string, action: string, params: Record<string, unknown>, success: string) {
  if (!deviceId.value || !available()) return
  pending.value = key
  try {
    await devices.sendCommand({ deviceId: deviceId.value, component, action, params })
    message.success(success)
  } catch (caught) {
    message.error(friendlyError(caught))
  } finally {
    pending.value = ''
  }
}

function toggle(key: string, component: string, action: string, current: boolean) {
  void command(
    key,
    component,
    action,
    { value: !current },
    !current ? '已提交开启指令，等待设备回报' : '已提交关闭指令，等待设备回报',
  )
}

function setBrightness(value: number) {
  if (!state.value) return
  brightness.value = value
  void command(
    'brightness',
    'ambient_light',
    'setBrightness',
    { value: Math.max(0, Math.min(100, Math.round(value))) },
    `已提交亮度 ${Math.round(value)}%`,
  )
}

function applyBrightness() {
  setBrightness(Number(brightness.value))
}

function applyColor(next?: string) {
  if (next) color.value = next
  const rgb = hexToRgb(color.value)
  if (!rgb) {
    message.error('请输入有效的十六进制颜色')
    return
  }
  colorDirty.value = false
  void command('color', 'ambient_light', 'setColor', { value: rgb }, `已提交灯光颜色 ${color.value.toUpperCase()}`)
}

function pickColor(value: string) {
  color.value = value
  colorDirty.value = false
  applyColor(value)
}

function switchMode(target: 'automatic' | 'manual') {
  if (!state.value || state.value.mode === target) return
  void command(
    'mode',
    'device',
    'setMode',
    { value: target },
    target === 'manual' ? '已提交切换为手动模式' : '已提交切换为自动模式',
  )
}

function onColorInput() {
  colorDirty.value = true
}

const allCapabilities = computed(() => view.value?.capabilities ?? [])
</script>

<template>
  <div class="page control-page">
    <div v-if="!deviceId || !summary" class="card empty-card">
      <SlidersHorizontal :size="30" />
      <h3>先选择一台设备</h3>
      <p>设备连接后，可在这里查看完整能力并下发控制指令。</p>
      <n-button type="primary" :loading="devices.loadingDevices" @click="devices.loadDevices()">加载设备</n-button>
    </div>

    <template v-else>
      <div v-if="!online" class="inline-note warn">
        <TriangleAlert :size="15" /> 设备当前离线。控制面板仍展示已知能力与历史指令，但下发会被禁用。
      </div>
      <div v-if="!state" class="inline-note warn">
        <TriangleAlert :size="15" /> 暂时没有收到设备状态快照，部分控制不可用。
      </div>
      <div v-if="devices.detailErrors[deviceId]" class="inline-note danger">
        {{ devices.detailErrors[deviceId] }}
      </div>

      <section class="control-banner">
        <div class="banner-title">
          <span class="banner-mark"><SlidersHorizontal :size="20" /></span>
          <div>
            <p class="eyebrow">DEVICE CONTROL</p>
            <h2>{{ summary.name }} · 设备控制</h2>
          </div>
        </div>
        <div class="banner-meta">
          <span class="tone-pill" :class="online ? 'tone-success' : 'tone-neutral'">
            <span class="dot"></span>{{ online ? '在线' : '离线' }}
          </span>
          <span class="faint">状态回报于 {{ formatDateTime(view?.stateReceivedAt) }}</span>
          <button type="button" class="refresh-btn" :disabled="devices.detailLoading[deviceId]" @click="refresh">
            <RefreshCw :size="15" /> 刷新
          </button>
        </div>
      </section>

      <div class="control-layout">
        <div class="col controls">
          <!-- Mode -->
          <section class="card control-card">
            <div class="card-head">
              <div>
                <h3 class="card-title">运行模式</h3>
                <p class="card-subtitle">自动模式遵循自动化规则，手动模式只响应人工指令。</p>
              </div>
              <span class="mode-pill" :class="state?.mode">{{ state?.mode === 'manual' ? 'MANUAL' : 'AUTOMATIC' }}</span>
            </div>
            <div class="mode-switcher" role="group" aria-label="运行模式">
              <button
                type="button"
                :class="{ active: state?.mode !== 'manual' }"
                :disabled="!available() || !can('device', 'setMode') || pending === 'mode'"
                @click="switchMode('automatic')"
              >
                <span class="mode-icon"><Power :size="18" /></span>
                <span><strong>自动模式</strong><small>云端 + 设备本地规则协同</small></span>
                <Check v-if="state?.mode !== 'manual'" :size="15" />
              </button>
              <button
                type="button"
                :class="{ active: state?.mode === 'manual' }"
                :disabled="!available() || !can('device', 'setMode') || pending === 'mode'"
                @click="switchMode('manual')"
              >
                <span class="mode-icon"><SlidersHorizontal :size="18" /></span>
                <span><strong>手动模式</strong><small>由你直接决定每个执行器</small></span>
                <Check v-if="state?.mode === 'manual'" :size="15" />
              </button>
            </div>
          </section>

          <!-- Fan -->
          <section v-if="can('fan', 'setPower')" class="card control-card">
            <div class="card-head">
              <div class="device-heading">
                <span class="device-mark fan"><Fan :size="22" /></span>
                <div>
                  <h3 class="card-title">风扇</h3>
                  <p class="card-subtitle">AO3400A · GPIO 26 · 低边开关</p>
                </div>
              </div>
              <n-button
                :type="state?.fanPower ? 'primary' : 'default'"
                :loading="pending === 'fan'"
                :disabled="!available()"
                @click="toggle('fan', 'fan', 'setPower', Boolean(state?.fanPower))"
              >
                {{ state?.fanPower ? '关闭风扇' : '打开风扇' }}
              </n-button>
            </div>
            <div class="state-band">
              <span class="band-dot" :class="{ on: state?.fanPower }"></span>
              <span>当前状态</span>
              <strong>{{ state?.fanPower ? '运行中' : '已关闭' }}</strong>
            </div>
          </section>

          <!-- Ambient light -->
          <section v-if="can('ambient_light', 'setPower')" class="card control-card">
            <div class="card-head">
              <div class="device-heading">
                <span class="device-mark light"><Lightbulb :size="22" /></span>
                <div>
                  <h3 class="card-title">氛围灯</h3>
                  <p class="card-subtitle">WS2812B · GPIO 23 · 单点 RGB LED</p>
                </div>
              </div>
              <n-button
                :type="state?.lightPower ? 'primary' : 'default'"
                :loading="pending === 'light'"
                :disabled="!available()"
                @click="toggle('light', 'ambient_light', 'setPower', Boolean(state?.lightPower))"
              >
                {{ state?.lightPower ? '关灯' : '开灯' }}
              </n-button>
            </div>

            <div class="light-grid">
              <div class="light-preview" :style="{ background: state?.lightPower ? color : 'var(--surface-soft)' }">
                <Palette :size="26" />
              </div>
              <div class="light-state">
                <p class="faint">当前灯光</p>
                <p class="light-status">{{ state?.lightPower ? '已开启' : '已关闭' }}</p>
                <p class="light-color mono">{{ rgbToHex(state?.lightR ?? 0, state?.lightG ?? 0, state?.lightB ?? 0).toUpperCase() }} · {{ state?.lightBrightness ?? 0 }}%</p>
              </div>
            </div>

            <div v-if="can('ambient_light', 'setBrightness')" class="control-row">
              <div class="row between">
                <span class="control-label">亮度</span>
                <span class="numeric control-value">{{ brightness }}%</span>
              </div>
              <input
                v-model.number="brightness"
                class="range"
                type="range"
                min="0"
                max="100"
                step="1"
                aria-label="灯光亮度"
                :disabled="!available() || pending === 'brightness'"
                @change="applyBrightness"
              />
              <div class="preset-row">
                <button v-for="value in [20, 50, 80, 100]" :key="value" type="button" :disabled="!available() || pending === 'brightness'" @click="setBrightness(value)">{{ value }}%</button>
              </div>
            </div>

            <div v-if="can('ambient_light', 'setColor')" class="control-row">
              <div class="row between">
                <span class="control-label">灯光颜色</span>
                <span class="numeric control-value mono">{{ color.toUpperCase() }}</span>
              </div>
              <div class="color-tools">
                <input
                  v-model="color"
                  type="color"
                  class="native-color"
                  aria-label="选择灯光颜色"
                  :disabled="!available() || pending === 'color'"
                  @input="onColorInput"
                  @change="applyColor()"
                />
                <div class="swatches">
                  <button
                    v-for="preset in colorPresets"
                    :key="preset.value"
                    type="button"
                    class="swatch"
                    :class="{ active: color.toLowerCase() === preset.value }"
                    :style="{ background: preset.value }"
                    :title="preset.name"
                    :aria-label="`灯光颜色 ${preset.name}`"
                    :disabled="!available() || pending === 'color'"
                    @click="pickColor(preset.value)"
                  ></button>
                </div>
                <n-button size="small" :loading="pending === 'color'" :disabled="!available() || !colorDirty" @click="applyColor()">应用颜色</n-button>
              </div>
            </div>
          </section>

          <!-- Buzzer / display -->
          <div class="small-controls">
            <section v-if="can('buzzer', 'setPower')" class="card control-card mini-control">
              <div class="row between">
                <div class="device-heading">
                  <span class="device-mark buzzer"><BellRing :size="19" /></span>
                  <div><h3 class="card-title">蜂鸣器</h3><p class="card-subtitle">有源 · 2.4 kHz</p></div>
                </div>
                <n-button size="small" :type="state?.buzzerPower ? 'primary' : 'default'" :loading="pending === 'buzzer'" :disabled="!available()" @click="toggle('buzzer', 'buzzer', 'setPower', Boolean(state?.buzzerPower))">
                  {{ state?.buzzerPower ? '关闭' : '开启' }}
                </n-button>
              </div>
              <p class="mini-state">{{ state?.buzzerPower ? '正在鸣响' : '静默' }}</p>
            </section>

            <section v-if="can('display', 'setPower')" class="card control-card mini-control">
              <div class="row between">
                <div class="device-heading">
                  <span class="device-mark display"><Monitor :size="19" /></span>
                  <div><h3 class="card-title">OLED 屏</h3><p class="card-subtitle">SSD1306 · 0.96 英寸</p></div>
                </div>
                <n-button size="small" :type="state?.displayPower ? 'primary' : 'default'" :loading="pending === 'display'" :disabled="!available()" @click="toggle('display', 'display', 'setPower', Boolean(state?.displayPower))">
                  {{ state?.displayPower ? '关闭' : '开启' }}
                </n-button>
              </div>
              <p class="mini-state">{{ state?.displayPower ? '显示屏已点亮' : '显示屏已熄灭' }}</p>
            </section>
          </div>
        </div>

        <aside class="col side">
          <section class="card capability-card">
            <div class="card-head compact">
              <h3 class="card-title">能力清单</h3>
              <span class="faint tiny">{{ allCapabilities.length }} 项</span>
            </div>
            <ul class="cap-list">
              <li v-for="item in allCapabilities" :key="`${item.component}.${item.action}`">
                <span class="cap-status" :class="{ off: !item.enabled }">
                  <component :is="item.enabled ? CircleCheck : CircleX" :size="14" />
                </span>
                <div>
                  <p class="cap-name">{{ item.description || `${item.component}.${item.action}` }}</p>
                  <p class="cap-key mono">{{ item.component }}.{{ item.action }}</p>
                </div>
              </li>
            </ul>
            <p v-if="!allCapabilities.length" class="faint empty-inline">该设备没有注册能力。</p>
            <p class="cap-note">仅当能力已启用且设备在线时，指令才会被服务端接受并发布。</p>
          </section>
        </aside>
      </div>

      <section class="card history-card">
        <div class="card-head">
          <div>
            <h3 class="card-title">指令历史</h3>
            <p class="card-subtitle">HTTP 202 只表示指令已受理；最终结果以 ACK / RESULT 为准。</p>
          </div>
          <n-select v-model:value="statusFilter" size="small" :options="statusOptions" style="width: 150px" />
        </div>
        <div v-if="!filteredCommands.length" class="soft-empty">此筛选条件下暂无指令记录。</div>
        <div v-else class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>指令</th>
                <th>状态</th>
                <th>来源</th>
                <th>提交时间</th>
                <th>耗时</th>
                <th>回执说明</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="command in filteredCommands" :key="command.commandId">
                <td>
                  <strong>{{ describeCommand(command) || `${command.component}.${command.action}` }}</strong>
                  <div class="cell-sub mono">{{ command.component }}.{{ command.action }} · {{ command.commandId.slice(0, 12) }}</div>
                </td>
                <td>
                  <span class="tone-pill" :class="`tone-${commandStatusTone(command.status)}`">
                    <span class="dot"></span>{{ commandStatusLabel(command.status) }}
                  </span>
                </td>
                <td>{{ command.source === 'AUTOMATION' ? '自动化' : command.source === 'DESKTOP' ? '桌面端' : command.source === 'MOBILE' ? '移动端' : command.source }}</td>
                <td class="mono nowrap">{{ formatDateTime(command.createdAt) }}</td>
                <td class="mono nowrap">{{ command.finishedAt ? formatDurationFromMs(Date.parse(command.finishedAt) - Date.parse(command.createdAt)) : '—' }}</td>
                <td>
                  <span :class="{ 'err-text': command.errorCode || command.status === 'FAILED' || command.status === 'TIMEOUT' }">
                    {{ commandStatusDetail(command.status, command.errorCode, command.errorMessage) }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.control-page { display: flex; flex-direction: column; gap: 18px; }
.empty-card { padding: 48px 24px; text-align: center; display: flex; flex-direction: column; gap: 10px; align-items: center; }
.empty-card h3 { margin: 4px 0 0; }
.empty-card p { margin: 0; color: var(--muted); font-size: 12px; }
.control-banner { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; }
.banner-title { display: flex; align-items: center; gap: 13px; }
.banner-mark { width: 44px; height: 44px; display: grid; place-items: center; border-radius: 14px; background: var(--brand-soft); color: var(--brand-strong); }
.banner-title h2 { margin: 2px 0 0; font-size: 21px; letter-spacing: -0.02em; }
.banner-meta { display: flex; align-items: center; gap: 13px; flex-wrap: wrap; font-size: 11px; }
.refresh-btn { border: 1px solid var(--line); border-radius: 9px; padding: 6px 11px; background: var(--surface); color: var(--muted); display: inline-flex; gap: 5px; align-items: center; font-size: 11px; }
.refresh-btn:hover { color: var(--brand-strong); border-color: var(--line-strong); }
.control-layout { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(235px, 0.55fr); gap: 18px; align-items: start; }
.controls { gap: 16px; }
.control-card { padding: 22px 24px; }
.device-heading { display: flex; align-items: center; gap: 11px; }
.device-mark { width: 40px; height: 40px; border-radius: 13px; display: grid; place-items: center; flex: 0 0 auto; }
.device-mark.fan { background: var(--info-soft); color: var(--info); }
.device-mark.light { background: var(--amber-soft); color: var(--amber); }
.device-mark.buzzer { background: var(--danger-soft); color: var(--danger); }
.device-mark.display { background: var(--violet-soft); color: var(--violet); }
.mode-pill { font-size: 9px; letter-spacing: 0.12em; font-weight: 700; border-radius: 999px; padding: 5px 9px; background: var(--brand-soft); color: var(--brand-strong); }
.mode-pill.manual { background: var(--amber-soft); color: var(--amber); }
.mode-switcher { display: grid; grid-template-columns: 1fr 1fr; gap: 11px; margin-top: 16px; }
.mode-switcher button { display: flex; align-items: center; gap: 10px; text-align: left; border: 1px solid var(--line); border-radius: 13px; padding: 12px 13px; background: var(--surface-soft); color: var(--muted); }
.mode-switcher button > span:nth-child(2) { display: flex; flex: 1; flex-direction: column; gap: 2px; }
.mode-switcher strong { font-size: 12.5px; font-weight: 650; color: var(--text-soft); }
.mode-switcher small { font-size: 10px; color: var(--muted); }
.mode-switcher button.active { border-color: var(--brand); background: var(--brand-soft); color: var(--brand-strong); }
.mode-switcher button.active strong { color: var(--brand-strong); }
.mode-switcher button:disabled { opacity: 0.5; }
.mode-icon { width: 30px; height: 30px; border-radius: 9px; background: var(--surface); display: grid; place-items: center; }
.state-band { display: flex; align-items: center; gap: 8px; border-top: 1px solid var(--line); margin-top: 16px; padding-top: 13px; font-size: 11px; color: var(--muted); }
.state-band strong { color: var(--text-soft); font-weight: 600; }
.band-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--faint); }
.band-dot.on { background: var(--brand); box-shadow: 0 0 0 3px var(--brand-soft); }
.light-grid { display: flex; gap: 14px; align-items: center; margin: 16px 0 3px; }
.light-preview { width: 78px; height: 58px; border-radius: 14px; display: grid; place-items: center; color: #ffffff80; border: 1px solid var(--line); box-shadow: inset 0 0 30px rgba(0, 0, 0, 0.16); }
.light-state p { margin: 0; }
.light-state .light-status { font-size: 14px; font-weight: 650; margin: 2px 0; }
.light-color { font-size: 10px; color: var(--muted); }
.control-row { border-top: 1px solid var(--line); padding-top: 14px; margin-top: 14px; }
.control-label { font-size: 12px; font-weight: 600; }
.control-value { font-size: 11px; color: var(--brand-strong); font-weight: 600; }
.range { width: 100%; accent-color: var(--brand); margin-top: 9px; }
.preset-row { display: flex; gap: 6px; margin-top: 7px; }
.preset-row button { border: 1px solid var(--line); border-radius: 7px; padding: 3px 9px; background: var(--surface-soft); font-size: 10px; color: var(--muted); }
.preset-row button:hover:not(:disabled) { border-color: var(--line-strong); color: var(--brand-strong); }
.color-tools { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 9px; }
.native-color { width: 42px; height: 30px; padding: 0; border: 1px solid var(--line); border-radius: 8px; background: transparent; }
.swatches { display: flex; gap: 6px; flex: 1; }
.swatch { width: 23px; height: 23px; border-radius: 50%; border: 2px solid transparent; box-shadow: 0 1px 3px #0001; }
.swatch.active { border-color: var(--text); }
.small-controls { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.mini-control { padding: 17px 18px; }
.mini-state { margin: 11px 0 0; font-size: 10.5px; color: var(--muted); }
.capability-card { padding: 20px 20px 16px; }
.cap-list { list-style: none; margin: 14px 0 0; padding: 0; display: grid; gap: 11px; }
.cap-list li { display: flex; gap: 8px; align-items: flex-start; }
.cap-status { color: var(--brand-strong); margin-top: 1px; }
.cap-status.off { color: var(--faint); }
.cap-name { margin: 0; font-size: 11px; line-height: 1.45; color: var(--text-soft); }
.cap-key { margin: 2px 0 0; font-size: 9.5px; color: var(--faint); }
.cap-note { margin: 15px 0 0; padding-top: 12px; border-top: 1px solid var(--line); color: var(--faint); font-size: 10px; line-height: 1.6; }
.empty-inline { font-size: 11px; }
.history-card { padding: 22px 24px; }
.cell-sub { font-size: 9.5px; color: var(--faint); margin-top: 3px; }
.nowrap { white-space: nowrap; }
.err-text { color: var(--danger); }
.soft-empty { padding: 22px 0 4px; color: var(--faint); font-size: 11.5px; text-align: center; }
.tiny { font-size: 10px; }
@media (max-width: 1000px) {
  .control-layout { grid-template-columns: 1fr; }
  .small-controls { grid-template-columns: 1fr 1fr; }
}
@media (max-width: 720px) {
  .small-controls { grid-template-columns: 1fr; }
  .mode-switcher { grid-template-columns: 1fr; }
}
</style>
