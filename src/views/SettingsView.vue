<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useMessage } from 'naive-ui'
import {
  ArrowRight,
  Check,
  Clock3,
  Info,
  Link2,
  Moon,
  Monitor,
  Plus,
  RefreshCw,
  Save,
  ScrollText,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Timer,
  User,
} from '@lucide/vue'
import { api } from '@/services/api'
import { ApiError, friendlyError, isUnauthorized } from '@/services/http'
import { useAppearanceStore, type ThemePreference } from '@/stores/appearance'
import { useAuthStore } from '@/stores/auth'
import { useDevicesStore } from '@/stores/devices'
import { availabilityLabel, formatDateTime } from '@/utils/format'

const auth = useAuthStore()
const appearance = useAppearanceStore()
const devices = useDevicesStore()
const router = useRouter()
const message = useMessage()

const themeChoices: { value: ThemePreference; label: string; sub: string; icon: unknown }[] = [
  { value: 'auto', label: '跟随系统', sub: '随系统外观切换', icon: Monitor },
  { value: 'light', label: '浅色', sub: '明亮、清晰', icon: Sun },
  { value: 'dark', label: '深色', sub: '低光环境下更舒适', icon: Moon },
]

const deviceId = computed(() => devices.selectedId ?? '')
const view = computed(() => (deviceId.value ? devices.viewFor(deviceId.value) : undefined))
const config = computed(() => view.value?.config)
const isAdmin = computed(() => auth.isAdmin)

const telemetryInput = ref<number | null>(null)
const heartbeatInput = ref<number | null>(null)
const configSaving = ref(false)
const configError = ref('')
const configSavedVersion = ref<number | null>(null)
const lastSavedAt = ref<string | null>(null)
const confirmUnbindId = ref<string | null>(null)

async function unbindDevice(deviceId: string) {
  if (confirmUnbindId.value !== deviceId) {
    confirmUnbindId.value = deviceId
    return
  }
  confirmUnbindId.value = null
  try {
    const result = await devices.unbindDevice(deviceId)
    if (result.removed) message.success('已解除该设备与当前账户的绑定')
    else message.info('当前账户未绑定该设备；管理员仍可查看全部设备')
  } catch (caught) {
    message.error(friendlyError(caught))
  }
}

const dirty = computed(() => {
  const c = config.value
  if (!c) return false
  return telemetryInput.value !== c.telemetryIntervalMs || heartbeatInput.value !== c.heartbeatIntervalMs
})

const avatarText = computed(() => (auth.user?.displayName || auth.user?.username || '栖').slice(0, 1).toUpperCase())
const roleLabel = computed(() => (isAdmin.value ? '管理员' : '普通成员'))
const userSince = computed(() => formatDateTime(auth.user?.createdAt))
const lastLogin = computed(() => formatDateTime(auth.user?.lastLoginAt))
const expiresAt = computed(() => formatDateTime(auth.expiresAt))

function syncInputs() {
  const current = config.value
  telemetryInput.value = current?.telemetryIntervalMs ?? null
  heartbeatInput.value = current?.heartbeatIntervalMs ?? null
  configError.value = ''
}

watch(
  () => `${deviceId.value}:${config.value?.configVersion ?? '-'}:${config.value?.telemetryIntervalMs ?? '-'}:${config.value?.heartbeatIntervalMs ?? '-'}`,
  syncInputs,
)

async function refreshDevice() {
  if (!deviceId.value) return
  await devices.loadDetail(deviceId.value)
  if (devices.detailErrors[deviceId.value]) message.error(devices.detailErrors[deviceId.value] ?? '刷新设备配置失败')
  else message.success('设备配置已刷新')
}

async function chooseDevice(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (!value || value === deviceId.value) return
  await devices.selectDevice(value)
}

function resetConfig() {
  syncInputs()
}

async function saveConfig() {
  const current = config.value
  if (!current || !deviceId.value) return
  configError.value = ''
  const telemetry = telemetryInput.value
  const heartbeat = heartbeatInput.value
  if (
    telemetry === null ||
    !Number.isInteger(telemetry) ||
    telemetry < 2000 ||
    telemetry > 3_600_000
  ) {
    configError.value = '遥测周期必须是 2000–3600000 毫秒的整数'
    return
  }
  if (
    heartbeat === null ||
    !Number.isInteger(heartbeat) ||
    heartbeat < 5000 ||
    heartbeat > 600_000
  ) {
    configError.value = '心跳周期必须是 5000–600000 毫秒的整数'
    return
  }
  if (telemetry === current.telemetryIntervalMs && heartbeat === current.heartbeatIntervalMs) {
    message.info('配置没有变化')
    return
  }
  configSaving.value = true
  try {
    const updated = await api.updateConfig(deviceId.value, {
      expectedVersion: current.configVersion,
      telemetryIntervalMs: telemetry,
      heartbeatIntervalMs: heartbeat,
    })
    configSavedVersion.value = updated.configVersion
    lastSavedAt.value = new Date().toISOString()
    telemetryInput.value = updated.telemetryIntervalMs
    heartbeatInput.value = updated.heartbeatIntervalMs
    message.success('配置已保存，等待设备确认生效')
    await devices.loadDetail(deviceId.value)
  } catch (caught) {
    if (isUnauthorized(caught)) {
      await auth.expire('登录已过期，请重新登录')
      return
    }
    if (caught instanceof ApiError && caught.status === 409) {
      configError.value = '配置版本已被其他终端更新，已为你刷新最新配置，请确认后重试。'
      await devices.loadDetail(deviceId.value)
    } else {
      configError.value = friendlyError(caught)
    }
    message.error(friendlyError(caught))
  } finally {
    configSaving.value = false
  }
}

async function logout() {
  await auth.logout()
  message.success('已退出登录，可重新选择服务器')
  await router.replace({ name: 'login' })
}

onMounted(() => {
  syncInputs()
  void (async () => {
    if (!devices.devices.length) await devices.loadDevices()
    if (deviceId.value && !devices.viewFor(deviceId.value)) await devices.loadDetail(deviceId.value)
    syncInputs()
  })()
})
</script>

<template>
  <div class="page settings-page">
    <section class="settings-hero">
      <div>
        <p class="eyebrow">DESKTOP PREFERENCES</p>
        <h2>把工作台调成顺手的样子</h2>
        <p>账户、外观、服务器连接与设备采样参数都在这里集中管理。</p>
      </div>
      <div class="hero-safety"><ShieldCheck :size="17" /><span>凭证保存在系统安全存储中，界面不会读取明文</span></div>
    </section>

    <div class="settings-top">
      <section class="card account-card">
        <div class="profile-row">
          <div class="profile-avatar">{{ avatarText }}</div>
          <div class="profile-text">
            <p class="profile-name">{{ auth.user?.displayName || auth.user?.username }}</p>
            <p class="profile-user"><span class="mono">@{{ auth.user?.username }}</span> · {{ roleLabel }}</p>
          </div>
          <span class="role-pill" :class="{ admin: isAdmin }">{{ isAdmin ? 'ADMIN' : 'USER' }}</span>
        </div>
        <dl class="detail-list">
          <div><dt>账户 ID</dt><dd class="mono">{{ auth.user?.id }}</dd></div>
          <div><dt>账户状态</dt><dd>{{ auth.user?.enabled ? '正常启用' : '已停用' }}</dd></div>
          <div><dt>加入时间</dt><dd>{{ userSince }}</dd></div>
          <div><dt>最近登录</dt><dd>{{ lastLogin }}</dd></div>
          <div><dt>当前会话有效期</dt><dd>{{ expiresAt }}</dd></div>
        </dl>
      </section>

      <section class="card appearance-card">
        <div class="card-head compact">
          <div>
            <h3 class="card-title">外观主题</h3>
            <p class="card-subtitle">选择最适合当前光线的界面。</p>
          </div>
          <Sun :size="18" class="accent-icon" />
        </div>
        <div class="theme-grid">
          <button
            v-for="choice in themeChoices"
            :key="choice.value"
            type="button"
            class="theme-choice"
            :class="{ active: appearance.preference === choice.value }"
            @click="appearance.setPreference(choice.value)"
          >
            <span class="theme-icon"><component :is="choice.icon" :size="19" /></span>
            <span class="theme-copy"><strong>{{ choice.label }}</strong><small>{{ choice.sub }}</small></span>
            <Check v-if="appearance.preference === choice.value" :size="15" class="theme-check" />
          </button>
        </div>
      </section>

      <section class="card connection-card">
        <div class="card-head compact">
          <div>
            <h3 class="card-title">服务器连接</h3>
            <p class="card-subtitle">REST 与实时 WebSocket 共用此服务器。</p>
          </div>
          <Server :size="18" class="accent-icon" />
        </div>
        <p class="server-url mono">{{ auth.serverUrl }}</p>
        <div class="connection-meta">
          <span class="tone-pill tone-success"><span class="dot"></span>已登录</span>
          <span class="faint">Token 到期：{{ expiresAt }}</span>
        </div>
        <p class="connection-tip">切换服务器需要重新登录；退出后原会话凭证会被清除。</p>
        <n-button secondary size="small" @click="logout">
          <template #icon><ArrowRight :size="14" /></template>退出并更换服务器
        </n-button>
      </section>
    </div>

    <section class="card device-binding-card">
      <div class="card-head">
        <div>
          <p class="eyebrow"><Link2 :size="13" /> DEVICE BINDING</p>
          <h3 class="card-title">设备绑定</h3>
          <p class="card-subtitle">用设备 SN 将环境节点绑定到当前账户。普通成员只能看到自己绑定的设备。</p>
        </div>
        <n-button type="primary" size="small" :loading="devices.bindingSubmitting" @click="devices.openBindingDialog()">
          <template #icon><Plus :size="14" /></template>绑定新设备
        </n-button>
      </div>

      <div v-if="!devices.devices.length" class="config-empty">
        <p>还没有可用的设备。点击「绑定新设备」，输入设备标签上的 SN 即可完成绑定。</p>
      </div>
      <div v-else class="binding-list">
        <article v-for="item in devices.devices" :key="item.deviceId" class="binding-row">
          <div class="binding-copy">
            <strong>{{ item.name }}</strong>
            <span class="mono binding-sn">SN {{ item.sn || '—' }}</span>
            <span class="binding-id mono">{{ item.deviceId }}</span>
          </div>
          <n-button
            size="small"
            :secondary="confirmUnbindId !== item.deviceId"
            :type="confirmUnbindId === item.deviceId ? 'error' : 'default'"
            :loading="devices.bindingSubmitting"
            @click="unbindDevice(item.deviceId)"
          >
            {{ confirmUnbindId === item.deviceId ? '再点一次确认解绑' : '解绑' }}
          </n-button>
        </article>
      </div>
      <p class="binding-tip">
        解绑只移除当前账户与设备的关联，不会删除遥测或自动化数据。管理员可查看全部设备，但解绑不会隐藏设备。
      </p>
    </section>

    <section class="card device-config-card">
      <div class="card-head">
        <div>
          <p class="eyebrow"><SlidersHorizontal :size="13" /> DEVICE CONFIGURATION</p>
          <h3 class="card-title">设备采样配置</h3>
          <p class="card-subtitle">修改后配置通过 MQTT 下发，需等待设备回报 appliedVersion 才算真正生效。</p>
        </div>
        <div class="config-actions">
          <n-button secondary size="small" :loading="devices.detailLoading[deviceId]" :disabled="!deviceId" @click="refreshDevice">
            <template #icon><RefreshCw :size="14" /></template>刷新
          </n-button>
        </div>
      </div>

      <div v-if="!devices.devices.length" class="config-empty">
        <p>还没有可用设备。设备上线并完成首次上报后，这里会出现采样配置。</p>
      </div>
      <template v-else>
        <div class="device-picker-row">
          <label class="picker-label" for="settings-device">配置目标</label>
          <select id="settings-device" class="picker-select" :value="deviceId" @change="chooseDevice">
            <option v-for="item in devices.devices" :key="item.deviceId" :value="item.deviceId">
              {{ item.name }} · {{ item.sn || item.deviceId }}
            </option>
          </select>
          <span v-if="view" class="tone-pill" :class="view.summary.online ? 'tone-success' : 'tone-neutral'">
            <span class="dot"></span>{{ availabilityLabel(view.summary.availability) }}
          </span>
        </div>

        <div v-if="devices.detailErrors[deviceId]" class="inline-note danger">{{ devices.detailErrors[deviceId] }}</div>

        <div v-if="!view" class="config-loading">
          <p>{{ devices.detailLoading[deviceId] ? '正在读取设备详情…' : '请选择一台设备以查看配置。' }}</p>
        </div>
        <template v-else-if="config">
          <div class="config-grid">
            <label class="config-field">
              <span class="config-label"><Timer :size="14" /> 遥测上报周期</span>
              <div class="config-input">
                <n-input-number v-model:value="telemetryInput" :min="2000" :max="3600000" :step="1000" :disabled="!isAdmin || configSaving" style="width: 100%" />
                <span>ms</span>
              </div>
              <small>2000 – 3600000 ms；决定传感器读数上报频率。</small>
            </label>
            <label class="config-field">
              <span class="config-label"><Clock3 :size="14" /> 心跳周期</span>
              <div class="config-input">
                <n-input-number v-model:value="heartbeatInput" :min="5000" :max="600000" :step="1000" :disabled="!isAdmin || configSaving" style="width: 100%" />
                <span>ms</span>
              </div>
              <small>5000 – 600000 ms；设备无数据上报时用于确认仍在线。</small>
            </label>
            <div class="config-readout">
              <div><span>服务器配置版本</span><strong class="mono">v{{ config.configVersion }}</strong></div>
              <div><span>设备已确认版本</span><strong class="mono">{{ config.appliedVersion === null ? '待确认' : `v${config.appliedVersion}` }}</strong></div>
              <div><span>配置更新时间</span><strong>{{ formatDateTime(config.updatedAt) }}</strong></div>
              <div><span>下发状态</span>
                <strong :class="config.appliedVersion === config.configVersion ? 'ok-text' : 'pending-text'">
                  {{ config.appliedVersion === config.configVersion ? '已确认生效' : '等待设备确认' }}
                </strong>
              </div>
            </div>
          </div>

          <div v-if="!isAdmin" class="inline-note warn"><ShieldCheck :size="15" /> 当前账户为普通成员，只能查看设备配置；修改配置需要管理员权限。</div>
          <div v-if="configError" class="inline-note danger" role="alert">{{ configError }}</div>
          <div v-if="configSavedVersion !== null" class="inline-note success-note">
            <Check :size="15" /> 已提交配置 v{{ configSavedVersion }}<template v-if="lastSavedAt"> · {{ formatDateTime(lastSavedAt) }}</template>，等待设备回执。
          </div>
          <div class="config-footer">
            <span class="config-note"><Info :size="13" /> 只把发生变化的设置写回服务端，并携带 expectedVersion 避免覆盖其他终端的修改。</span>
            <div class="config-buttons" v-if="isAdmin">
              <n-button secondary size="small" :disabled="!dirty || configSaving" @click="resetConfig">还原</n-button>
              <n-button type="primary" size="small" :loading="configSaving" :disabled="!dirty" @click="saveConfig">
                <template #icon><Save :size="14" /></template>保存配置
              </n-button>
            </div>
          </div>
        </template>
      </template>
    </section>

    <div class="settings-bottom">
      <section v-if="isAdmin" class="card admin-entry">
        <span class="admin-icon"><ScrollText :size="20" /></span>
        <div>
          <h3 class="card-title">操作审计日志</h3>
          <p class="card-subtitle">管理员的配置、规则与手动指令操作均有记录，可筛选与查看请求详情。</p>
        </div>
        <n-button secondary size="small" @click="router.push({ name: 'operations' })">
          打开操作日志 <ArrowRight :size="14" />
        </n-button>
      </section>

      <section class="card about-card">
        <div class="about-mark"><User :size="18" /></div>
        <div>
          <h3 class="card-title">SmartHomeHub · 智能家居工作台</h3>
          <p class="card-subtitle">Tauri 2 · Vue 3 · Pinia · ECharts · 桌面客户端 v0.1.0</p>
        </div>
        <span class="about-pill">DESKTOP</span>
      </section>
    </div>
  </div>
</template>

<style scoped>
.settings-page { display: flex; flex-direction: column; gap: 16px; container-type: inline-size; }
.settings-hero { display: flex; justify-content: space-between; align-items: flex-end; gap: 20px; flex-wrap: wrap; }
.settings-hero .eyebrow { margin: 0; color: var(--brand-strong); font-size: 10px; }
.settings-hero h2 { margin: 8px 0 6px; font-size: 27px; letter-spacing: -0.03em; line-height: 1.25; font-weight: 720; }
.settings-hero p:last-child { margin: 0; font-size: 12px; color: var(--muted); }
.hero-safety { display: inline-flex; align-items: center; gap: 7px; color: var(--muted); font-size: 10.5px; background: var(--surface); border: 1px solid var(--line); border-radius: 99px; padding: 6px 11px; }
.hero-safety svg { color: var(--brand-strong); }
.settings-top { display: grid; grid-template-columns: 1.15fr 1fr 0.95fr; gap: 14px; align-items: stretch; }
.account-card, .appearance-card, .connection-card { padding: 20px; min-width: 0; }
.profile-row { display: flex; align-items: center; gap: 12px; }
.profile-avatar { width: 47px; height: 47px; display: grid; place-items: center; border-radius: 15px; background: linear-gradient(145deg, #276f5d, #0d4134); color: #ecfff8; font-size: 19px; font-weight: 700; flex: 0 0 auto; }
.profile-text { min-width: 0; flex: 1; }
.profile-name { margin: 0; font-size: 16px; font-weight: 680; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.profile-user { margin: 4px 0 0; font-size: 10.5px; color: var(--muted); }
.role-pill { font-size: 9px; letter-spacing: 0.05em; padding: 4px 7px; border-radius: 6px; color: #3a7bb1; background: rgba(84, 157, 218, 0.12); font-weight: 680; }
.role-pill.admin { color: #9a6a12; background: rgba(227, 172, 65, 0.16); }
.detail-list { margin: 16px 0 0; padding: 12px 0 0; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 7px; }
.detail-list div { display: flex; justify-content: space-between; gap: 16px; }
.detail-list dt { font-size: 10.5px; color: var(--muted); flex: 0 0 auto; }
.detail-list dd { margin: 0; text-align: right; font-size: 10.5px; color: var(--text-soft); overflow-wrap: anywhere; }
.accent-icon { color: var(--brand-strong); }
.theme-grid { display: flex; flex-direction: column; gap: 7px; margin-top: 15px; }
.theme-choice { display: flex; align-items: center; gap: 10px; border: 1px solid var(--line); border-radius: 11px; background: var(--surface-soft); padding: 8px 10px; text-align: left; cursor: pointer; width: 100%; color: var(--text); }
.theme-choice:hover { border-color: var(--line-strong); }
.theme-choice.active { border-color: var(--brand); background: color-mix(in srgb, var(--brand) 8%, transparent); }
.theme-icon { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; background: var(--surface); color: var(--muted); }
.theme-choice.active .theme-icon { color: var(--brand-strong); }
.theme-copy { display: flex; flex-direction: column; gap: 1px; }
.theme-copy strong { font-size: 11.5px; font-weight: 620; }
.theme-copy small { font-size: 9.5px; color: var(--muted); }
.theme-check { margin-left: auto; color: var(--brand-strong); }
.server-url { margin: 16px 0 10px; font-size: 11.5px; padding: 10px 11px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface-soft); overflow-wrap: anywhere; }
.connection-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 10px; }
.connection-tip { margin: 10px 0 12px; font-size: 10px; color: var(--muted); line-height: 1.6; }
.device-config-card { padding: 22px 24px; }
.device-binding-card { padding: 22px 24px; }
.device-binding-card .card-head .eyebrow { display: inline-flex; align-items: center; gap: 5px; margin: 0 0 6px; color: var(--brand-strong); font-size: 9.5px; }
.binding-list { margin-top: 15px; display: flex; flex-direction: column; gap: 7px; }
.binding-row { display: flex; align-items: center; gap: 12px; padding: 10px 13px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface-soft); }
.binding-copy { display: flex; flex-wrap: wrap; align-items: baseline; gap: 5px 12px; flex: 1; min-width: 0; }
.binding-copy strong { font-size: 12px; }
.binding-sn { font-size: 10.5px; color: var(--text-soft); }
.binding-id { font-size: 9.5px; color: var(--faint); }
.binding-tip { margin: 12px 0 0; font-size: 10px; line-height: 1.6; color: var(--muted); }
.device-config-card .card-head .eyebrow { display: inline-flex; align-items: center; gap: 5px; margin: 0 0 6px; color: var(--brand-strong); font-size: 9.5px; }
.config-actions { flex-shrink: 0; }
.device-picker-row { display: flex; align-items: center; gap: 9px; margin-top: 16px; flex-wrap: wrap; }
.picker-label { font-size: 10.5px; color: var(--muted); }
.picker-select { border: 1px solid var(--line); border-radius: 9px; height: 32px; min-width: 220px; padding: 0 9px; background: var(--surface-soft); color: var(--text); font-size: 11px; }
.config-grid { display: grid; grid-template-columns: 1fr 1fr 1.25fr; gap: 16px; margin-top: 18px; align-items: start; }
.config-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.config-label { display: inline-flex; align-items: center; gap: 5px; color: var(--text-soft); font-size: 11px; font-weight: 620; }
.config-input { display: flex; align-items: center; gap: 7px; font-size: 10.5px; color: var(--muted); }
.config-field small { font-size: 9.5px; color: var(--muted); line-height: 1.55; }
.config-readout { border-left: 1px solid var(--line); padding-left: 18px; display: flex; flex-direction: column; gap: 6px; }
.config-readout div { display: flex; justify-content: space-between; gap: 12px; font-size: 10.5px; }
.config-readout span { color: var(--muted); }
.config-readout strong { font-weight: 580; color: var(--text-soft); text-align: right; }
.ok-text { color: #198a6d; }
.pending-text { color: #a47722; }
.config-footer { display: flex; justify-content: space-between; align-items: center; gap: 14px; margin-top: 17px; padding-top: 13px; border-top: 1px solid var(--line); flex-wrap: wrap; }
.config-note { display: inline-flex; align-items: flex-start; gap: 5px; color: var(--faint); font-size: 10px; line-height: 1.6; }
.config-note svg { flex-shrink: 0; margin-top: 1px; }
.config-buttons { display: flex; gap: 7px; }
.success-note { margin-top: 12px; }
.config-empty, .config-loading { padding: 25px 0 8px; text-align: center; color: var(--muted); font-size: 11px; }
.settings-bottom { display: grid; grid-template-columns: 1fr; gap: 12px; }
.admin-entry { display: flex; align-items: center; gap: 12px; padding: 15px 18px; flex-wrap: wrap; }
.admin-entry > div { flex: 1; min-width: 200px; }
.admin-icon { width: 37px; height: 37px; display: grid; place-items: center; border-radius: 11px; color: #a47722; background: rgba(227, 172, 65, 0.13); }
.about-card { display: flex; align-items: center; gap: 11px; padding: 13px 16px; }
.about-card > div:nth-child(2) { flex: 1; min-width: 0; }
.about-mark { width: 32px; height: 32px; display: grid; place-items: center; border-radius: 9px; background: var(--surface-soft); color: var(--brand-strong); }
.about-pill { font-size: 8.5px; letter-spacing: 0.12em; font-weight: 700; color: var(--faint); }
@container (max-width: 1000px) {
  .settings-top { grid-template-columns: 1fr 1fr; }
  .connection-card { grid-column: span 2; }
  .config-grid { grid-template-columns: 1fr 1fr; }
  .config-readout { grid-column: span 2; border-left: 0; border-top: 1px solid var(--line); padding: 13px 0 0; }
}
@container (max-width: 620px) {
  .settings-top { grid-template-columns: 1fr; }
  .connection-card { grid-column: auto; }
  .config-grid { grid-template-columns: 1fr; }
  .config-readout { grid-column: auto; }
}
</style>
