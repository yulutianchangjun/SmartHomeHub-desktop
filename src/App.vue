<script setup lang="ts">
import { computed, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import { NConfigProvider, NMessageProvider, darkTheme, dateZhCN, zhCN } from 'naive-ui'
import type { GlobalThemeOverrides } from 'naive-ui'
import { useAppearanceStore } from '@/stores/appearance'
import { useAuthStore } from '@/stores/auth'
import { useAutomationStore } from '@/stores/automation'
import { useDevicesStore } from '@/stores/devices'
import { useRealtimeStore } from '@/stores/realtime'

const appearance = useAppearanceStore()
const auth = useAuthStore()
const automation = useAutomationStore()
const devices = useDevicesStore()
const realtime = useRealtimeStore()
const route = useRoute()
const router = useRouter()

const theme = computed(() => (appearance.isDark ? darkTheme : null))

const themeOverrides = computed<GlobalThemeOverrides>(() => {
  const dark = appearance.isDark
  return {
    common: {
      primaryColor: dark ? '#2ac2a1' : '#0f9f84',
      primaryColorHover: dark ? '#52d4b6' : '#19b596',
      primaryColorPressed: dark ? '#1a9d83' : '#0b7c68',
      primaryColorSuppl: dark ? '#2ac2a1' : '#0f9f84',
      infoColor: dark ? '#5aabe6' : '#2a7fb8',
      successColor: dark ? '#42c196' : '#198a67',
      warningColor: dark ? '#e2ad58' : '#b87c20',
      errorColor: dark ? '#ee7f7f' : '#c84d4d',
      bodyColor: dark ? '#091713' : '#f1f5f2',
      cardColor: dark ? '#10221d' : '#ffffff',
      modalColor: dark ? '#112721' : '#ffffff',
      popoverColor: dark ? '#132a24' : '#ffffff',
      inputColor: dark ? '#0d1e19' : '#fbfdfc',
      borderColor: dark ? 'rgba(168, 201, 189, 0.18)' : 'rgba(18, 61, 50, 0.14)',
      dividerColor: dark ? 'rgba(168, 201, 189, 0.12)' : 'rgba(18, 61, 50, 0.10)',
      textColor1: dark ? '#e6f3ee' : '#13261f',
      textColor2: dark ? '#c0d3cb' : '#334b42',
      textColor3: dark ? '#8ca39a' : '#6c8178',
      borderRadius: '10px',
      borderRadiusSmall: '8px',
      fontFamily: "'Inter', 'HarmonyOS Sans SC', 'Microsoft YaHei UI', 'PingFang SC', 'Segoe UI', sans-serif",
    },
    Button: {
      borderRadiusMedium: '10px',
      fontWeight: '600',
      fontWeightStrong: '600',
    },
    Input: { borderRadius: '10px' },
    Select: { peers: { InternalSelection: { borderRadius: '10px' } } },
    Pagination: { itemBorderRadius: '8px' },
    Dialog: { borderRadius: '18px' },
    Tabs: { tabBorderRadius: '8px' },
  }
})

watch(
  () => auth.sessionKey,
  (key) => {
    if (!key) return
    void devices.syncFromSnapshot()
    void automation.syncFromSnapshot()
  },
  { immediate: true },
)

watch(
  () => realtime.resyncToken,
  () => {
    if (!auth.isAuthenticated) return
    void devices.syncFromSnapshot()
    void automation.syncFromSnapshot()
  },
)

watch(
  () => auth.phase,
  (phase, previous) => {
    if (phase === 'signedOut' && previous === 'signedIn' && route.meta.requiresAuth) {
      const query: Record<string, string> = {}
      if (route.fullPath !== '/' && route.fullPath !== '/dashboard') query.redirect = route.fullPath
      void router.replace({ name: 'login', query })
    }
  },
)
</script>

<template>
  <n-config-provider :theme="theme" :theme-overrides="themeOverrides" :locale="zhCN" :date-locale="dateZhCN">
    <n-message-provider placement="top-right" :max="3">
      <div class="app-root" :class="appearance.isDark ? 'theme-dark' : 'theme-light'">
        <div v-if="auth.phase === 'booting'" class="boot-screen">
          <div class="boot-mark"><span class="brand-leaf">栖</span></div>
          <p class="boot-title">SmartHomeHub</p>
          <p class="boot-sub">SMART HOME HUB</p>
          <div class="boot-loader"><span></span><span></span><span></span></div>
        </div>
        <RouterView v-else />
      </div>
    </n-message-provider>
  </n-config-provider>
</template>
