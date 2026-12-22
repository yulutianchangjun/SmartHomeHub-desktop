<script setup lang="ts">
import { computed } from 'vue'
import type { Component } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { useMessage } from 'naive-ui'
import {
  Bot,
  ChevronDown,
  History,
  LayoutDashboard,
  Leaf,
  Link2,
  Monitor,
  Moon,
  ScrollText,
  Settings,
  SlidersHorizontal,
  Sun,
  Thermometer,
} from '@lucide/vue'
import RealtimeBadge from './RealtimeBadge.vue'
import DeviceBindingModal from './DeviceBindingModal.vue'
import { useAppearanceStore } from '@/stores/appearance'
import type { ThemePreference } from '@/stores/appearance'
import { useAuthStore } from '@/stores/auth'
import { useDevicesStore } from '@/stores/devices'
import { availabilityLabel } from '@/utils/format'

interface NavItem {
  name: string
  label: string
  hint: string
  icon: Component
}

const route = useRoute()
const router = useRouter()
const message = useMessage()
const auth = useAuthStore()
const devices = useDevicesStore()
const appearance = useAppearanceStore()

const mainNav: NavItem[] = [
  { name: 'dashboard', label: '运行总览', hint: '一屏掌握全局', icon: LayoutDashboard },
  { name: 'environment', label: '环境监测', hint: '实时传感器读数', icon: Thermometer },
  { name: 'control', label: '设备控制', hint: '手动调节与回执', icon: SlidersHorizontal },
  { name: 'history', label: '历史数据', hint: '趋势与回溯', icon: History },
  { name: 'automation', label: '自动化', hint: '规则与执行日志', icon: Bot },
  { name: 'settings', label: '设置', hint: '账户与设备', icon: Settings },
]

const adminNav: NavItem[] = [{ name: 'operations', label: '操作日志', hint: '审计轨迹', icon: ScrollText }]

const isActive = (name: string) => {
  if (name === 'automation') return route.path === '/automation' || route.path.startsWith('/automation/')
  return route.name === name
}

const deviceOptions = computed(() => devices.devices)
const currentSummary = computed(() => (devices.selectedId ? devices.summaryFor(devices.selectedId) : undefined))
const avatarText = computed(() => (auth.user?.displayName || auth.user?.username || '栖').slice(0, 1).toUpperCase())
const roleLabel = computed(() => (auth.isAdmin ? '管理员' : '成员'))

const themeLabel = computed(() => {
  if (appearance.preference === 'auto') return '跟随系统'
  return appearance.preference === 'dark' ? '深色' : '浅色'
})

const themeOptions = computed(() => [
  { label: '跟随系统', key: 'auto' },
  { label: '浅色模式', key: 'light' },
  { label: '深色模式', key: 'dark' },
])

const userOptions = computed(() => {
  const items: { label?: string; key?: string; type?: 'divider' }[] = [
    { key: 'settings', label: '账户与设置' },
  ]
  if (auth.isAdmin) items.push({ key: 'operations', label: '操作审计日志' })
  items.push({ key: 'divider', type: 'divider' })
  items.push({ key: 'logout', label: '退出登录' })
  return items
})

function onPickDevice(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (value) void devices.selectDevice(value)
}

function onThemeSelect(key: string | number) {
  appearance.setPreference(String(key) as ThemePreference)
}

async function onUserSelect(key: string | number) {
  if (key === 'settings') await router.push({ name: 'settings' })
  else if (key === 'operations') await router.push({ name: 'operations' })
  else if (key === 'logout') {
    await auth.logout()
    message.success('已安全退出登录')
    await router.replace({ name: 'login' })
  }
}

const todayLabel = computed(() =>
  new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date()),
)
</script>

<template>
  <div class="app-shell">
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-mark">
          <Leaf :size="21" :stroke-width="2.1" />
        </div>
        <div class="brand-type">
          <p class="brand-name">SmartHomeHub</p>
          <p class="brand-sub">SMART HOME HUB</p>
        </div>
      </div>

      <div class="pick-block">
        <p class="side-eyebrow">当前设备</p>
        <div class="pick-shell">
          <span class="pick-dot" :class="currentSummary?.online ? 'online' : 'offline'"></span>
          <select
            class="device-pick"
            :value="devices.selectedId ?? ''"
            aria-label="选择当前设备"
            :disabled="!deviceOptions.length"
            @change="onPickDevice"
          >
            <option v-if="!deviceOptions.length" value="">暂无设备</option>
            <option v-for="item in deviceOptions" :key="item.deviceId" :value="item.deviceId">
              {{ item.name }} · {{ item.sn || item.deviceId }}
            </option>
          </select>
          <ChevronDown :size="15" class="pick-chevron" />
        </div>
        <p class="pick-meta">
          {{ currentSummary ? availabilityLabel(currentSummary.availability) : '等待设备上报' }}
          <span v-if="currentSummary"> · {{ currentSummary.model || '未知型号' }}</span>
        </p>
        <p v-if="currentSummary?.sn" class="pick-sn">SN {{ currentSummary.sn }}</p>
        <button type="button" class="bind-trigger" @click="devices.openBindingDialog()">
          <Link2 :size="13" />
          绑定新设备
        </button>
      </div>

      <nav class="nav-block" aria-label="主导航">
        <p class="side-eyebrow">工作台</p>
        <RouterLink
          v-for="item in mainNav"
          :key="item.name"
          :to="{ name: item.name }"
          class="nav-link"
          :class="{ active: isActive(item.name) }"
        >
          <span class="nav-icon"><component :is="item.icon" :size="18" :stroke-width="1.8" /></span>
          <span class="nav-copy">
            <span class="nav-label">{{ item.label }}</span>
            <span class="nav-hint">{{ item.hint }}</span>
          </span>
        </RouterLink>

        <template v-if="auth.isAdmin">
          <p class="side-eyebrow admin-eyebrow">管理</p>
          <RouterLink
            v-for="item in adminNav"
            :key="item.name"
            :to="{ name: item.name }"
            class="nav-link"
            :class="{ active: isActive(item.name) }"
          >
            <span class="nav-icon"><component :is="item.icon" :size="18" :stroke-width="1.8" /></span>
            <span class="nav-copy">
              <span class="nav-label">{{ item.label }}</span>
              <span class="nav-hint">{{ item.hint }}</span>
            </span>
          </RouterLink>
        </template>
      </nav>

      <div class="side-foot">
        <div class="foot-orb"></div>
        <div class="foot-copy">
          <p class="foot-title">让环境自己呼吸</p>
          <p class="foot-sub">本地优先 · 实时同步 · 自动化</p>
        </div>
        <div class="foot-day">{{ todayLabel }}</div>
      </div>
    </aside>

    <div class="main-area">
      <header class="topbar">
        <div class="topbar-title">
          <p class="eyebrow top-eyebrow">{{ route.meta.eyebrow || 'SMART HOME HUB' }}</p>
          <h1>{{ route.meta.title || 'SmartHomeHub' }}</h1>
          <p class="topbar-desc">{{ route.meta.description }}</p>
        </div>
        <div class="topbar-actions">
          <RealtimeBadge />
          <n-dropdown :options="themeOptions" trigger="click" @select="onThemeSelect">
            <button type="button" class="icon-button" :title="`外观：${themeLabel}`" aria-label="切换外观">
              <Sun v-if="appearance.preference === 'light'" :size="17" />
              <Moon v-else-if="appearance.preference === 'dark'" :size="17" />
              <Monitor v-else :size="17" />
            </button>
          </n-dropdown>
          <n-dropdown :options="userOptions" trigger="click" placement="bottom-end" @select="onUserSelect">
            <button type="button" class="user-chip" aria-label="账户菜单">
              <span class="avatar">{{ avatarText }}</span>
              <span class="user-text">
                <span class="user-name">{{ auth.user?.displayName || auth.user?.username }}</span>
                <span class="user-role">{{ roleLabel }}</span>
              </span>
              <ChevronDown :size="14" class="muted" />
            </button>
          </n-dropdown>
        </div>
      </header>
      <main class="view-wrap">
        <RouterView v-slot="{ Component }">
          <Transition name="page-swap" mode="out-in">
            <component :is="Component" :key="route.name === 'automation-edit' ? route.params.ruleId as string : route.name as string" />
          </Transition>
        </RouterView>
      </main>
    </div>
    <DeviceBindingModal v-model:show="devices.bindingDialogOpen" />
  </div>
</template>

<style scoped>
.app-shell {
  display: grid;
  grid-template-columns: 244px minmax(0, 1fr);
  height: 100vh;
  width: 100%;
}
.sidebar {
  height: 100vh;
  display: flex;
  flex-direction: column;
  padding: 26px 16px 18px;
  color: var(--sidebar-text);
  background:
    radial-gradient(300px 320px at 0% 0%, rgba(84, 212, 174, 0.18), transparent 70%),
    radial-gradient(260px 300px at 85% 105%, rgba(228, 180, 87, 0.12), transparent 70%),
    var(--sidebar);
  border-right: 1px solid var(--sidebar-line);
  position: relative;
  overflow: hidden;
  z-index: 5;
}
.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 8px;
  margin-bottom: 30px;
}
.brand-mark {
  width: 40px;
  height: 40px;
  border-radius: 13px;
  display: grid;
  place-items: center;
  color: #063a2d;
  background: linear-gradient(140deg, #7fe4c3, #44b898);
  box-shadow: 0 10px 28px rgba(46, 190, 150, 0.28);
}
.brand-name {
  font-size: 21px;
  font-weight: 760;
  letter-spacing: 0.1em;
  line-height: 1.15;
}
.brand-sub {
  font-size: 8.5px;
  letter-spacing: 0.2em;
  color: var(--sidebar-muted);
  margin-top: 3px;
  font-weight: 620;
}
.side-eyebrow {
  color: var(--sidebar-muted);
  font-size: 10px;
  letter-spacing: 0.13em;
  margin: 0 10px 8px;
  font-weight: 650;
  text-transform: uppercase;
}
.pick-block {
  padding: 0 4px 22px;
}
.pick-shell {
  display: flex;
  align-items: center;
  gap: 7px;
  border-radius: 13px;
  background: var(--sidebar-soft);
  border: 1px solid var(--sidebar-line);
  height: 38px;
  padding: 0 8px 0 11px;
  position: relative;
}
.pick-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex: 0 0 auto;
  background: #7c948c;
}
.pick-dot.online {
  background: #35d5a9;
  box-shadow: 0 0 0 3px rgba(53, 213, 169, 0.14);
}
.pick-dot.offline {
  background: #e09976;
}
.device-pick {
  appearance: none;
  flex: 1;
  min-width: 0;
  background: transparent;
  border: 0;
  outline: none;
  color: var(--sidebar-text);
  font-size: 12.5px;
  font-weight: 600;
  padding: 4px 0;
  cursor: pointer;
}
.device-pick:disabled {
  cursor: not-allowed;
  color: var(--sidebar-muted);
}
.device-pick option {
  background: #0d2b24;
  color: #e6f5ee;
}
.pick-chevron {
  color: var(--sidebar-muted);
  flex: 0 0 auto;
  pointer-events: none;
}
.pick-meta {
  margin: 8px 5px 0;
  color: var(--sidebar-muted);
  font-size: 10.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pick-sn {
  margin: 4px 5px 0;
  color: var(--sidebar-muted);
  font-size: 10px;
  font-family: 'SFMono-Regular', Consolas, monospace;
  letter-spacing: 0.02em;
  overflow-wrap: anywhere;
}
.bind-trigger {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin: 8px 5px 0;
  padding: 3px 0;
  border: 0;
  background: transparent;
  color: #7ee3c3;
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.bind-trigger:hover {
  color: #b5f5e3;
}
.nav-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: 12px;
}
.admin-eyebrow {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--sidebar-line);
}
.nav-link {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 9px 10px;
  border-radius: 13px;
  color: var(--sidebar-muted);
  transition: background 160ms ease, color 160ms ease;
  border: 1px solid transparent;
}
.nav-link:hover {
  color: var(--sidebar-text);
  background: rgba(183, 239, 219, 0.06);
}
.nav-link.active {
  color: #f1fff9;
  background: linear-gradient(90deg, rgba(105, 224, 186, 0.19), rgba(105, 224, 186, 0.04));
  border-color: rgba(126, 233, 199, 0.14);
}
.nav-icon {
  width: 32px;
  height: 32px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: rgba(185, 239, 218, 0.05);
}
.nav-link.active .nav-icon {
  color: #86efcf;
  background: rgba(111, 230, 193, 0.14);
}
.nav-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.nav-label {
  font-size: 13px;
  font-weight: 650;
}
.nav-hint {
  font-size: 10px;
  opacity: 0.68;
}
.side-foot {
  margin-top: 10px;
  border: 1px solid var(--sidebar-line);
  border-radius: 18px;
  padding: 16px 14px 12px;
  background: rgba(1, 14, 11, 0.26);
  position: relative;
  overflow: hidden;
  flex-shrink: 0;
}
.foot-orb {
  position: absolute;
  right: -22px;
  top: -24px;
  width: 84px;
  height: 84px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, rgba(135, 245, 209, 0.35), rgba(27, 145, 117, 0.02));
  filter: blur(0.5px);
}
.foot-copy {
  position: relative;
}
.foot-title {
  font-size: 12.5px;
  font-weight: 650;
}
.foot-sub {
  font-size: 10px;
  color: var(--sidebar-muted);
  margin-top: 5px;
}
.foot-day {
  margin-top: 16px;
  padding-top: 10px;
  border-top: 1px solid var(--sidebar-line);
  color: var(--sidebar-muted);
  font-size: 10.5px;
  letter-spacing: 0.03em;
}
.main-area {
  height: 100vh;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  padding: 22px 32px 14px;
  flex-shrink: 0;
}
.top-eyebrow {
  color: var(--brand-strong);
  font-size: 10px;
  margin-bottom: 6px;
}
.topbar-title h1 {
  font-size: 25px;
  letter-spacing: -0.025em;
  font-weight: 720;
  line-height: 1.25;
}
.topbar-desc {
  margin-top: 4px;
  color: var(--muted);
  font-size: 12.5px;
}
.topbar-actions {
  display: flex;
  align-items: center;
  gap: 9px;
  flex-shrink: 0;
}
.user-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  border-radius: 14px;
  padding: 3px 9px 3px 4px;
  height: 42px;
  transition: border-color 160ms ease;
}
.user-chip:hover {
  border-color: var(--line-strong);
}
.avatar {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  background: linear-gradient(145deg, #266e5c, #0d4134);
  color: #e8fff5;
  display: grid;
  place-items: center;
  font-size: 12.5px;
  font-weight: 720;
}
.user-text {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  line-height: 1.2;
}
.user-name {
  font-size: 12px;
  font-weight: 650;
  max-width: 110px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.user-role {
  font-size: 10px;
  color: var(--muted);
  margin-top: 2px;
}
.view-wrap {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 8px 32px 44px;
  scrollbar-gutter: stable;
}
.page-swap-enter-active,
.page-swap-leave-active {
  transition: opacity 0.14s ease, transform 0.14s ease;
}
.page-swap-enter-from {
  opacity: 0;
  transform: translateY(6px);
}
.page-swap-leave-to {
  opacity: 0;
  transform: translateY(-3px);
}
@container (max-width: 900px) {
  .topbar-desc {
    display: none;
  }
}
@media (max-width: 1240px) {
  .app-shell {
    grid-template-columns: 220px minmax(0, 1fr);
  }
  .topbar,
  .view-wrap {
    padding-left: 24px;
    padding-right: 24px;
  }
  .user-text {
    display: none;
  }
  .user-chip {
    gap: 2px;
    padding: 3px 5px 3px 4px;
  }
}
</style>
