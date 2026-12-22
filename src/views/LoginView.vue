<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowRight, Bot, Leaf, Lock, Moon, Server, ShieldCheck, Sun, User, Wifi } from '@lucide/vue'
import { useAppearanceStore } from '@/stores/appearance'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const appearance = useAppearanceStore()
const router = useRouter()
const route = useRoute()

const username = ref('')
const password = ref('')
const server = ref(auth.serverUrl)
const localError = ref('')

const displayError = computed(() => localError.value || auth.error)

async function submit() {
  localError.value = ''
  if (!username.value.trim() || !password.value) {
    localError.value = '请输入用户名和密码'
    return
  }
  if (!server.value.trim()) {
    localError.value = '请输入服务器地址'
    return
  }
  const ok = await auth.login(username.value, password.value, server.value)
  if (!ok) return
  const redirect = route.query.redirect
  const target = typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : '/dashboard'
  await router.replace(target)
}

function toggleTheme() {
  appearance.setPreference(appearance.isDark ? 'light' : 'dark')
}

function clearError() {
  localError.value = ''
  if (auth.error) auth.clearError()
}
</script>

<template>
  <div class="login-screen">
    <section class="login-hero">
      <div class="hero-top">
        <div class="hero-brand">
          <div class="hero-mark"><Leaf :size="22" :stroke-width="2" /></div>
          <div>
            <p class="hero-name">SmartHomeHub</p>
            <p class="hero-sub">SMART HOME HUB</p>
          </div>
        </div>
        <span class="hero-edition">DESKTOP CONSOLE · 2026</span>
      </div>

      <div class="hero-visual" aria-hidden="true">
        <div class="halo halo-1"></div>
        <div class="halo halo-2"></div>
        <div class="halo halo-3"></div>
        <div class="orb orb-1"></div>
        <div class="orb orb-2"></div>
        <div class="hero-glyph"><Leaf :size="68" :stroke-width="1.15" /></div>
        <div class="float-tag tag-a"><Wifi :size="13" /> 实时在线</div>
        <div class="float-tag tag-b"><Bot :size="13" /> 自动响应</div>
        <div class="float-tag tag-c"><ShieldCheck :size="13" /> 本地优先</div>
      </div>

      <div class="hero-copy">
        <p class="hero-kicker">A QUIETER WAY TO LIVE</p>
        <h1>让空间，<br />懂得<span>呼吸</span>。</h1>
        <p class="hero-lead">从一线传感，到云端决策，再到指尖掌控。<br />把环境的细微变化，变成恰到好处的回应。</p>
        <div class="hero-points">
          <div class="hero-point">
            <span class="point-icon"><Wifi :size="16" /></span>
            <div><p>感知此刻</p><small>温度 · 湿度 · 气压 · 光照 · 人体存在</small></div>
          </div>
          <div class="hero-point">
            <span class="point-icon"><Bot :size="16" /></span>
            <div><p>自主响应</p><small>本地规则与云端自动化协同运行</small></div>
          </div>
          <div class="hero-point">
            <span class="point-icon"><ShieldCheck :size="16" /></span>
            <div><p>安心掌控</p><small>权限分级、操作留痕、实时状态可追溯</small></div>
          </div>
        </div>
      </div>

      <p class="hero-foot">让科技融入生活　／　SmartHomeHub</p>
    </section>

    <section class="login-side">
      <div class="side-tools">
        <button type="button" class="theme-text" @click="toggleTheme">
          <Moon v-if="appearance.isDark" :size="15" />
          <Sun v-else :size="15" />
          {{ appearance.isDark ? '深色模式' : '浅色模式' }}
        </button>
      </div>

      <div class="login-panel">
        <p class="eyebrow login-eyebrow">WELCOME HOME</p>
        <h2>欢迎回来。</h2>
        <p class="login-lead">登录 SmartHomeHub，让家中的每一台设备听你调度。</p>

        <form class="login-form" @submit.prevent="submit">
          <label class="field-block">
            <span class="field-label"><User :size="14" /> 用户名</span>
            <n-input
              v-model:value="username"
              size="large"
              placeholder="请输入用户名"
              :disabled="auth.busy"
              autocomplete="username"
              data-testid="login-username"
              @update:value="clearError"
            />
          </label>

          <label class="field-block">
            <span class="field-label"><Lock :size="14" /> 密码</span>
            <n-input
              v-model:value="password"
              size="large"
              type="password"
              show-password-on="click"
              placeholder="请输入密码"
              :disabled="auth.busy"
              autocomplete="current-password"
              data-testid="login-password"
              @update:value="clearError"
            />
          </label>

          <label class="field-block">
            <span class="field-label"><Server :size="14" /> 服务器地址</span>
            <n-input
              v-model:value="server"
              size="large"
              placeholder="http://127.0.0.1:8080"
              :disabled="auth.busy"
              data-testid="login-server"
              @update:value="clearError"
            />
            <span class="field-help">默认连接本机开发服务器，也可填写部署在局域网内的后端地址。</span>
          </label>

          <Transition name="fade-list">
            <div v-if="displayError" class="login-error" role="alert">
              {{ displayError }}
            </div>
          </Transition>
          <div v-if="auth.notice" class="login-notice">{{ auth.notice }}</div>

          <n-button
            block
            type="primary"
            size="large"
            attr-type="submit"
            :loading="auth.busy"
            :disabled="auth.busy"
            class="login-submit"
          >
            <span>进入控制台</span>
            <ArrowRight v-if="!auth.busy" :size="17" />
          </n-button>
        </form>

        <div class="login-or"><span>安全会话</span></div>
        <p class="login-safe">
          <ShieldCheck :size="15" />
          <span>登录凭证通过系统安全存储加密保存在本机；所有设备写入操作均由后端校验，并记录审计日志。</span>
        </p>
      </div>

      <div class="side-foot">
        <span>SmartHomeHub 桌面控制台</span>
        <span>v0.1.0 · Phase 6</span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.login-screen {
  display: grid;
  grid-template-columns: minmax(0, 1.08fr) minmax(430px, 0.92fr);
  height: 100vh;
  overflow: hidden;
  background: var(--surface);
}
.login-hero {
  position: relative;
  overflow: hidden;
  color: #e9fff6;
  padding: 34px 46px 30px;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(780px 580px at 82% 30%, rgba(58, 206, 164, 0.22), transparent 64%),
    radial-gradient(540px 420px at 0% 100%, rgba(218, 175, 81, 0.14), transparent 62%),
    linear-gradient(148deg, #092b23 0%, #0d3c31 47%, #0b2c26 100%);
}
.login-hero::before {
  content: '';
  position: absolute;
  inset: 0;
  opacity: 0.3;
  pointer-events: none;
  background-image: radial-gradient(rgba(203, 247, 229, 0.35) 0.7px, transparent 0.7px);
  background-size: 18px 18px;
  mask-image: linear-gradient(to bottom, black, transparent 68%);
}
.login-hero::after {
  content: '';
  position: absolute;
  right: -150px;
  bottom: -180px;
  width: 520px;
  height: 520px;
  border-radius: 50%;
  border: 1px solid rgba(193, 246, 225, 0.12);
  box-shadow: 0 0 0 46px rgba(193, 246, 225, 0.025), 0 0 0 94px rgba(193, 246, 225, 0.02);
}
.hero-top,
.hero-copy,
.hero-foot,
.hero-visual {
  position: relative;
  z-index: 1;
}
.hero-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}
.hero-brand {
  display: flex;
  align-items: center;
  gap: 12px;
}
.hero-mark {
  width: 42px;
  height: 42px;
  border-radius: 13px;
  display: grid;
  place-items: center;
  background: rgba(236, 255, 247, 0.11);
  color: #9af1d4;
  border: 1px solid rgba(178, 244, 222, 0.22);
}
.hero-name {
  font-size: 22px;
  font-weight: 760;
  letter-spacing: 0.14em;
  line-height: 1.1;
}
.hero-sub {
  font-size: 8px;
  letter-spacing: 0.24em;
  opacity: 0.55;
  margin-top: 4px;
}
.hero-edition {
  font-size: 9.5px;
  letter-spacing: 0.17em;
  color: rgba(216, 248, 236, 0.55);
  border: 1px solid rgba(206, 246, 231, 0.18);
  border-radius: 999px;
  padding: 7px 12px;
}
.hero-visual {
  flex: 1;
  min-height: 160px;
  max-height: 330px;
  display: grid;
  place-items: center;
  position: relative;
}
.halo {
  position: absolute;
  left: 50%;
  top: 50%;
  border-radius: 50%;
  border: 1px solid rgba(178, 243, 218, 0.12);
  transform: translate(-50%, -50%);
}
.halo-1 {
  width: 240px;
  height: 240px;
}
.halo-2 {
  width: 360px;
  height: 360px;
  border-style: dashed;
  opacity: 0.6;
  animation: spin-slow 50s linear infinite;
}
.halo-3 {
  width: 480px;
  height: 480px;
  opacity: 0.45;
}
@keyframes spin-slow {
  to {
    transform: translate(-50%, -50%) rotate(360deg);
  }
}
.orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(1px);
}
.orb-1 {
  width: 14px;
  height: 14px;
  left: calc(50% + 130px);
  top: 24%;
  background: #f0c46e;
  box-shadow: 0 0 30px #f0c46e88;
}
.orb-2 {
  width: 9px;
  height: 9px;
  left: calc(50% - 158px);
  top: 72%;
  background: #7ce5c4;
  box-shadow: 0 0 24px #7ce5c488;
}
.hero-glyph {
  width: 166px;
  height: 166px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #a5f1d7;
  background: radial-gradient(circle at 38% 30%, rgba(179, 247, 225, 0.22), rgba(33, 135, 111, 0.1) 55%, rgba(12, 48, 40, 0.28));
  border: 1px solid rgba(182, 242, 222, 0.28);
  box-shadow: 0 0 80px rgba(53, 199, 158, 0.16), inset 0 0 36px rgba(136, 240, 205, 0.08);
}
.float-tag {
  position: absolute;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 11px;
  border-radius: 999px;
  border: 1px solid rgba(187, 244, 222, 0.17);
  background: rgba(11, 39, 32, 0.7);
  color: rgba(231, 255, 246, 0.86);
  font-size: 10.5px;
  backdrop-filter: blur(8px);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.12);
}
.tag-a {
  left: 6%;
  top: 26%;
}
.tag-b {
  right: 5%;
  top: 54%;
}
.tag-c {
  left: 17%;
  bottom: 9%;
}
.hero-kicker {
  color: #d5b267;
  letter-spacing: 0.2em;
  font-size: 10px;
  font-weight: 650;
  margin-bottom: 14px;
}
.hero-copy h1 {
  font-family: 'Songti SC', 'STSong', 'SimSun', serif;
  font-weight: 700;
  font-size: clamp(44px, 4.5vw, 68px);
  line-height: 1.18;
  letter-spacing: 0.06em;
}
.hero-copy h1 span {
  color: #97ebce;
}
.hero-lead {
  margin-top: 20px;
  color: rgba(219, 246, 236, 0.67);
  font-size: 13px;
  line-height: 1.9;
  max-width: 440px;
}
.hero-points {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
  margin-top: 30px;
  padding-top: 22px;
  border-top: 1px solid rgba(208, 247, 233, 0.13);
  max-width: 560px;
}
.hero-point {
  display: flex;
  align-items: flex-start;
  gap: 9px;
}
.point-icon {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  background: rgba(136, 232, 200, 0.11);
  color: #85e5c8;
  flex: 0 0 auto;
}
.hero-point p {
  font-size: 12.5px;
  font-weight: 650;
  color: #e0f9ef;
}
.hero-point small {
  display: block;
  margin-top: 4px;
  font-size: 10px;
  line-height: 1.6;
  color: rgba(206, 239, 226, 0.5);
}
.hero-foot {
  margin-top: 24px;
  font-size: 10px;
  letter-spacing: 0.11em;
  color: rgba(203, 238, 224, 0.38);
}
.login-side {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 30px 52px 24px;
  background: var(--surface);
  overflow-y: auto;
}
.side-tools {
  display: flex;
  justify-content: flex-end;
}
.theme-text {
  border: 1px solid var(--line);
  background: var(--surface-soft);
  color: var(--muted);
  border-radius: 999px;
  padding: 7px 13px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 550;
}
.theme-text:hover {
  color: var(--brand-strong);
  border-color: var(--line-strong);
}
.login-panel {
  margin: auto;
  width: 100%;
  max-width: 400px;
  padding: 26px 0;
}
.login-eyebrow {
  color: var(--brand-strong);
  margin-bottom: 13px;
}
.login-panel h2 {
  font-size: 34px;
  font-weight: 750;
  letter-spacing: -0.04em;
  line-height: 1.25;
}
.login-lead {
  margin-top: 10px;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.75;
}
.login-form {
  margin-top: 28px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.field-block {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.field-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 650;
  color: var(--text-soft);
  padding-left: 2px;
}
.field-help {
  font-size: 10.5px;
  color: var(--faint);
  line-height: 1.5;
  padding-left: 2px;
}
.login-error,
.login-notice {
  border-radius: 11px;
  padding: 10px 13px;
  font-size: 12px;
  color: var(--danger);
  background: var(--danger-soft);
  line-height: 1.55;
}
.login-notice {
  color: var(--amber);
  background: var(--amber-soft);
}
.login-submit {
  margin-top: 4px;
  height: 44px;
  font-size: 14px;
  display: flex;
  gap: 6px;
}
.login-or {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 22px 0 14px;
  color: var(--faint);
  font-size: 10px;
  letter-spacing: 0.1em;
}
.login-or::before,
.login-or::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--line);
}
.login-safe {
  display: flex;
  gap: 8px;
  color: var(--faint);
  font-size: 11px;
  line-height: 1.65;
}
.login-safe svg {
  flex: 0 0 auto;
  margin-top: 1px;
  color: var(--brand);
}
.side-foot {
  display: flex;
  justify-content: space-between;
  color: var(--faint);
  font-size: 10.5px;
  letter-spacing: 0.04em;
}
@media (max-width: 1250px) {
  .login-hero {
    padding-left: 34px;
    padding-right: 34px;
  }
  .login-side {
    padding-left: 38px;
    padding-right: 38px;
  }
  .hero-points {
    gap: 12px;
  }
  .float-tag {
    display: none;
  }
}
@media (max-height: 760px) {
  .hero-visual {
    display: none;
  }
  .hero-copy {
    margin-top: auto;
    margin-bottom: auto;
  }
}
</style>
