<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useMessage } from 'naive-ui'
import {
  Activity,
  Bot,
  CircleCheck,
  CircleX,
  Pencil,
  Plus,
  RefreshCw,
  ScrollText,
  Timer,
  Trash2,
} from '@lucide/vue'
import type { AutomationLogQuery } from '@/services/api'
import { friendlyError } from '@/services/http'
import { useAutomationStore } from '@/stores/automation'
import { useDevicesStore } from '@/stores/devices'
import type { AutomationRule } from '@/types/contracts'
import { describeAutomationAction, describeRuleCondition } from '@/utils/automation'
import {
  edgeLabel,
  engineLabel,
  formatDateTime,
  formatDurationFromMs,
} from '@/utils/format'

type TabKey = 'rules' | 'logs'

const automation = useAutomationStore()
const devices = useDevicesStore()
const router = useRouter()
const message = useMessage()

const activeTab = ref<TabKey>('rules')
const ruleSearch = ref('')
const ruleDevice = ref('')
const ruleEngine = ref('')
const ruleEnabled = ref('')

const logPage = ref(1)
const logFilter = reactive({
  deviceId: '',
  engine: '',
  success: '' as '' | 'true' | 'false',
})

const stats = computed(() => {
  const enabled = automation.rules.filter((rule) => rule.enabled).length
  const backend = automation.rules.filter((rule) => rule.engine === 'BACKEND').length
  const device = automation.rules.filter((rule) => rule.engine === 'DEVICE').length
  return { enabled, backend, device }
})

const filteredRules = computed(() => {
  const keyword = ruleSearch.value.trim().toLowerCase()
  return automation.rules.filter((rule) => {
    if (ruleDevice.value && rule.deviceId !== ruleDevice.value) return false
    if (ruleEngine.value && rule.engine !== ruleEngine.value) return false
    if (ruleEnabled.value === 'enabled' && !rule.enabled) return false
    if (ruleEnabled.value === 'disabled' && rule.enabled) return false
    if (!keyword) return true
    return `${rule.name} ${rule.description ?? ''} ${rule.deviceId}`.toLowerCase().includes(keyword)
  })
})

const logPages = computed(() => Math.max(1, Math.ceil(automation.logTotal / 50)))

function deviceName(deviceId: string): string {
  return devices.summaryFor(deviceId)?.name ?? deviceId
}

function conditionText(rule: AutomationRule): string {
  return describeRuleCondition(rule.trigger, rule.condition)
}

function cooldownText(ms: number | null): string {
  return ms && ms > 0 ? formatDurationFromMs(ms) : '无冷却'
}

function detailText(detail: unknown): string {
  if (detail === null || detail === undefined) return ''
  try {
    return JSON.stringify(detail, null, 2)
  } catch {
    return String(detail)
  }
}

function logQuery(page = logPage.value): AutomationLogQuery {
  const query: AutomationLogQuery = { page, size: 50 }
  if (logFilter.deviceId) query.deviceId = logFilter.deviceId
  if (logFilter.engine) query.engine = logFilter.engine
  if (logFilter.success) query.success = logFilter.success === 'true'
  return query
}

async function refreshRules(showMessage = false) {
  await automation.loadRules({ size: 100 })
  if (automation.rulesError) message.error(automation.rulesError)
  else if (showMessage) message.success('规则列表已刷新')
}

async function loadLogs(page = logPage.value) {
  logPage.value = page
  await automation.loadLogs(logQuery(page))
  if (automation.logsError) message.error(automation.logsError)
}

function onLogFilterChange() {
  void loadLogs(1)
}

function goLogPage(page: number) {
  if (page !== logPage.value) void loadLogs(page)
}

function switchTab(tab: TabKey) {
  activeTab.value = tab
  if (tab === 'rules') void refreshRules()
  else void loadLogs(logPage.value)
}

async function toggleRule(rule: AutomationRule, enabled: boolean) {
  try {
    await automation.setRuleEnabled(rule, enabled)
    message.success(enabled ? `已启用「${rule.name}」` : `已停用「${rule.name}」`)
  } catch (caught) {
    message.error(friendlyError(caught))
  }
}

async function removeRule(rule: AutomationRule) {
  if (!window.confirm(`确定删除规则「${rule.name}」吗？此操作不可撤销。`)) return
  try {
    await automation.deleteRule(rule)
    message.success('规则已删除')
  } catch (caught) {
    message.error(friendlyError(caught))
  }
}

onMounted(() => {
  if (!devices.devices.length) void devices.loadDevices()
  void refreshRules()
  void loadLogs(1)
})
</script>

<template>
  <div class="page automation-page">
    <section class="auto-hero">
      <div class="hero-copy">
        <p class="eyebrow"><Bot :size="13" /> AUTOMATION STUDIO</p>
        <h2>让环境学会自己思考</h2>
        <p>
          为设备编写「条件 → 动作」规则。BACKEND 规则在云端评估，DEVICE 规则由设备本地执行；
          每条规则的执行痕迹都会保留在日志中。
        </p>
      </div>
      <div class="hero-actions">
        <n-button secondary :loading="automation.rulesLoading" @click="refreshRules(true)">
          <template #icon><RefreshCw :size="15" /></template>刷新
        </n-button>
        <n-button type="primary" @click="router.push({ name: 'automation-new' })">
          <template #icon><Plus :size="16" /></template>新建规则
        </n-button>
      </div>
    </section>

    <section class="stat-row" aria-label="自动化统计">
      <div class="stat-card">
        <span class="stat-icon mint"><Activity :size="19" /></span>
        <div><strong>{{ automation.rules.length }}</strong><span>规则总数</span></div>
      </div>
      <div class="stat-card">
        <span class="stat-icon amber"><CircleCheck :size="19" /></span>
        <div><strong>{{ stats.enabled }}</strong><span>已启用</span></div>
      </div>
      <div class="stat-card">
        <span class="stat-icon sky"><Bot :size="19" /></span>
        <div><strong>{{ stats.backend }} <small>/ {{ stats.device }}</small></strong><span>BACKEND / DEVICE</span></div>
      </div>
      <div class="stat-card">
        <span class="stat-icon violet"><ScrollText :size="19" /></span>
        <div><strong>{{ automation.logTotal }}</strong><span>执行记录</span></div>
      </div>
    </section>

    <div class="auto-tabs" role="tablist" aria-label="自动化视图">
      <button type="button" role="tab" :aria-selected="activeTab === 'rules'" :class="{ active: activeTab === 'rules' }" @click="switchTab('rules')">
        <Bot :size="16" /> 规则
        <span class="tab-count">{{ automation.rules.length }}</span>
      </button>
      <button type="button" role="tab" :aria-selected="activeTab === 'logs'" :class="{ active: activeTab === 'logs' }" @click="switchTab('logs')">
        <ScrollText :size="16" /> 执行日志
        <span class="tab-count">{{ automation.logTotal }}</span>
      </button>
    </div>

    <!-- Rules -->
    <template v-if="activeTab === 'rules'">
      <div class="filter-bar">
        <div class="search-box">
          <input v-model="ruleSearch" type="search" placeholder="搜索规则名称、描述或设备 ID…" aria-label="搜索规则" />
        </div>
        <select v-model="ruleDevice" class="filter-select" aria-label="按设备筛选">
          <option value="">全部设备</option>
          <option v-for="item in devices.devices" :key="item.deviceId" :value="item.deviceId">{{ item.name }}</option>
        </select>
        <select v-model="ruleEngine" class="filter-select" aria-label="按引擎筛选">
          <option value="">全部引擎</option>
          <option value="BACKEND">云端 BACKEND</option>
          <option value="DEVICE">本地 DEVICE</option>
        </select>
        <select v-model="ruleEnabled" class="filter-select" aria-label="按启用状态筛选">
          <option value="">全部状态</option>
          <option value="enabled">已启用</option>
          <option value="disabled">已停用</option>
        </select>
        <span class="filter-count">{{ filteredRules.length }} / {{ automation.rules.length }} 条</span>
      </div>

      <div v-if="automation.rulesError" class="inline-note danger">{{ automation.rulesError }}</div>

      <div v-if="automation.rulesLoading && !automation.rules.length" class="card empty-panel">
        <p>正在读取自动化规则…</p>
      </div>

      <div v-else-if="!automation.rules.length" class="card empty-panel">
        <span class="empty-icon"><Bot :size="30" /></span>
        <h3>还没有自动化规则</h3>
        <p>从一条简单的规则开始，例如“温度高于 30 ℃ 时打开风扇”。</p>
        <n-button type="primary" @click="router.push({ name: 'automation-new' })">创建第一条规则</n-button>
      </div>

      <div v-else-if="!filteredRules.length" class="card empty-panel">
        <p>没有符合筛选条件的规则。</p>
        <button type="button" class="text-link" @click="ruleSearch = ''; ruleDevice = ''; ruleEngine = ''; ruleEnabled = ''">清除筛选条件</button>
      </div>

      <div v-else class="rule-list">
        <article v-for="rule in filteredRules" :key="rule.ruleId" class="rule-card" :class="{ disabled: !rule.enabled }">
          <div class="rule-main">
            <div class="rule-heading">
              <div class="rule-title-wrap">
                <h3>{{ rule.name }}</h3>
                <span class="engine-badge" :class="rule.engine === 'DEVICE' ? 'device' : 'backend'">{{ engineLabel(rule.engine) }}</span>
                <span class="priority-badge">P{{ rule.priority }}</span>
              </div>
              <p v-if="rule.description" class="rule-desc">{{ rule.description }}</p>
              <p class="rule-device"><span class="device-dot"></span>{{ deviceName(rule.deviceId) }} <span class="mono">{{ rule.deviceId }}</span></p>
            </div>

            <div class="rule-flow">
              <div class="flow-block trigger">
                <p class="flow-label">当</p>
                <p class="flow-value">{{ conditionText(rule) }}</p>
              </div>
              <span class="flow-arrow" aria-hidden="true">→</span>
              <div class="flow-block action">
                <p class="flow-label">那么（触发）</p>
                <ul>
                  <li v-for="(action, index) in rule.onTrue" :key="`t-${index}`">{{ describeAutomationAction(action) }}</li>
                </ul>
                <template v-if="rule.onFalse.length">
                  <p class="flow-label another">否则（恢复）</p>
                  <ul class="false-actions">
                    <li v-for="(action, index) in rule.onFalse" :key="`f-${index}`">{{ describeAutomationAction(action) }}</li>
                  </ul>
                </template>
              </div>
            </div>

            <div class="rule-meta">
              <span><Timer :size="13" /> 冷却 {{ cooldownText(rule.cooldownMs) }}</span>
              <span v-if="rule.condition.hysteresis">回差 {{ rule.condition.hysteresis }}</span>
              <span>版本 v{{ rule.version }} · 更新于 {{ formatDateTime(rule.updatedAt) }}</span>
            </div>
          </div>

          <div class="rule-side">
            <div class="rule-switch">
              <span class="switch-caption" :class="{ off: !rule.enabled }">{{ rule.enabled ? '已启用' : '已停用' }}</span>
              <n-switch
                :value="rule.enabled"
                :loading="automation.togglingId === rule.ruleId"
                :disabled="automation.togglingId !== null && automation.togglingId !== rule.ruleId"
                size="small"
                @update:value="(value: boolean) => toggleRule(rule, value)"
              />
            </div>
            <div class="rule-buttons">
              <n-button size="small" secondary @click="router.push({ name: 'automation-edit', params: { ruleId: rule.ruleId } })">
                <template #icon><Pencil :size="14" /></template>编辑
              </n-button>
              <n-button size="small" ghost type="error" :loading="automation.deletingId === rule.ruleId" @click="removeRule(rule)">
                <template #icon><Trash2 :size="14" /></template>删除
              </n-button>
            </div>
            <p class="rule-id mono">{{ rule.ruleId.slice(0, 12) }}…</p>
          </div>
        </article>
      </div>
    </template>

    <!-- Logs -->
    <template v-else>
      <div class="filter-bar">
        <select v-model="logFilter.deviceId" class="filter-select" aria-label="按设备筛选日志" @change="onLogFilterChange">
          <option value="">全部设备</option>
          <option v-for="item in devices.devices" :key="item.deviceId" :value="item.deviceId">{{ item.name }}</option>
        </select>
        <select v-model="logFilter.engine" class="filter-select" aria-label="按引擎筛选日志" @change="onLogFilterChange">
          <option value="">全部引擎</option>
          <option value="BACKEND">云端 BACKEND</option>
          <option value="DEVICE">本地 DEVICE</option>
        </select>
        <select v-model="logFilter.success" class="filter-select" aria-label="按执行结果筛选日志" @change="onLogFilterChange">
          <option value="">全部结果</option>
          <option value="true">执行成功</option>
          <option value="false">执行失败</option>
        </select>
        <button type="button" class="refresh-link" :disabled="automation.logsLoading" @click="loadLogs(logPage)">
          <RefreshCw :size="14" :class="{ spin: automation.logsLoading }" /> 刷新日志
        </button>
        <span class="filter-count">共 {{ automation.logTotal }} 条</span>
      </div>

      <div v-if="automation.logsError" class="inline-note danger">{{ automation.logsError }}</div>

      <div v-if="automation.logsLoading && !automation.logs.length" class="card empty-panel">
        <p>正在读取执行日志…</p>
      </div>
      <div v-else-if="!automation.logs.length" class="card empty-panel">
        <span class="empty-icon"><ScrollText :size="30" /></span>
        <h3>暂无执行日志</h3>
        <p>规则被触发后，云端与设备都会在此留下执行记录。</p>
      </div>
      <div v-else class="log-list">
        <article v-for="log in automation.logs" :key="log.logId" class="log-card" :class="{ failed: !log.success }">
          <span class="log-status"><component :is="log.success ? CircleCheck : CircleX" :size="19" /></span>
          <div class="log-body">
            <div class="log-top">
              <h3>{{ log.ruleName }}</h3>
              <span class="engine-badge" :class="log.engine === 'DEVICE' ? 'device' : 'backend'">{{ engineLabel(log.engine) }}</span>
              <span class="edge-badge">{{ edgeLabel(log.edge) }}</span>
              <span class="log-time">{{ formatDateTime(log.triggeredAt) }}</span>
            </div>
            <p class="log-sub">
              {{ deviceName(log.deviceId) }} · 规则 v{{ log.ruleVersion }}
              <template v-if="log.errorCode"> · <span class="error-code mono">{{ log.errorCode }}</span></template>
            </p>
            <details v-if="log.detail" class="log-detail">
              <summary>查看执行详情</summary>
              <pre>{{ detailText(log.detail) }}</pre>
            </details>
          </div>
          <span class="result-badge" :class="log.success ? 'ok' : 'fail'">{{ log.success ? '成功' : '失败' }}</span>
        </article>
      </div>

      <div v-if="logPages > 1" class="log-pager">
        <n-pagination :page="logPage" :page-count="logPages" :disabled="automation.logsLoading" @update:page="goLogPage" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.automation-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  container-type: inline-size;
}
.auto-hero {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 24px;
  flex-wrap: wrap;
  padding: 4px 2px 2px;
}
.hero-copy .eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--brand-strong);
  font-size: 10px;
  margin: 0;
}
.hero-copy h2 {
  margin: 8px 0 8px;
  font-size: 28px;
  line-height: 1.25;
  letter-spacing: -0.035em;
  font-weight: 720;
}
.hero-copy p:last-child {
  margin: 0;
  max-width: 660px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.8;
}
.hero-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}
.stat-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.stat-card {
  display: flex;
  align-items: center;
  gap: 12px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  padding: 14px 16px;
  box-shadow: var(--shadow-card);
}
.stat-icon {
  width: 38px;
  height: 38px;
  flex: 0 0 auto;
  border-radius: 12px;
  display: grid;
  place-items: center;
}
.stat-icon.mint { background: rgba(52, 211, 177, 0.12); color: #1ba98c; }
.stat-icon.amber { background: rgba(240, 180, 76, 0.14); color: #b7811c; }
.stat-icon.sky { background: rgba(92, 168, 230, 0.13); color: #3a8dc9; }
.stat-icon.violet { background: rgba(158, 138, 250, 0.13); color: #7e6ad8; }
.stat-card strong { display: block; font-size: 21px; line-height: 1.15; font-weight: 700; letter-spacing: -0.03em; }
.stat-card strong small { font-size: 12px; font-weight: 500; color: var(--muted); }
.stat-card span:not(.stat-icon) { display: block; margin-top: 3px; font-size: 10px; color: var(--muted); }
.auto-tabs {
  display: flex;
  gap: 4px;
  border-bottom: 1px solid var(--line);
}
.auto-tabs button {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  border: 0;
  background: transparent;
  color: var(--muted);
  padding: 10px 14px;
  font-size: 12.5px;
  font-weight: 620;
  border-bottom: 2px solid transparent;
  cursor: pointer;
}
.auto-tabs button:hover { color: var(--text); }
.auto-tabs button.active { color: var(--brand-strong); border-bottom-color: var(--brand); }
.tab-count { font-size: 10px; padding: 1px 6px; border-radius: 99px; background: var(--surface-soft); color: var(--muted); }
.filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.search-box { flex: 1 1 220px; min-width: 180px; }
.search-box input,
.filter-select {
  height: 34px;
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  padding: 0 10px;
  font-size: 11.5px;
  outline: none;
}
.filter-select { width: auto; min-width: 98px; }
.search-box input:focus,
.filter-select:focus { border-color: var(--brand); }
.filter-count { margin-left: auto; color: var(--muted); font-size: 10.5px; white-space: nowrap; }
.refresh-link { display: inline-flex; align-items: center; gap: 5px; border: 0; background: transparent; color: var(--brand-strong); font-size: 11px; cursor: pointer; }
.refresh-link:disabled { opacity: 0.5; cursor: default; }
.spin { animation: spin 900ms linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.empty-panel {
  padding: 54px 24px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 9px;
  color: var(--muted);
}
.empty-panel h3 { margin: 0; color: var(--text); font-size: 15px; }
.empty-panel p { margin: 0; font-size: 11.5px; }
.empty-icon {
  display: grid;
  place-items: center;
  width: 62px;
  height: 62px;
  border-radius: 20px;
  color: var(--brand-strong);
  background: var(--surface-soft);
}
.text-link { border: 0; background: transparent; color: var(--brand-strong); cursor: pointer; font-size: 11.5px; }
.rule-list { display: flex; flex-direction: column; gap: 12px; }
.rule-card {
  display: flex;
  gap: 18px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  padding: 19px 21px;
  box-shadow: var(--shadow-card);
}
.rule-card.disabled { opacity: 0.78; }
.rule-main { min-width: 0; flex: 1; }
.rule-heading h3 { margin: 0; font-size: 15px; font-weight: 680; letter-spacing: -0.015em; }
.rule-title-wrap { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.engine-badge,
.priority-badge,
.edge-badge {
  display: inline-flex;
  align-items: center;
  font-size: 9.5px;
  font-weight: 650;
  line-height: 1;
  padding: 4px 7px;
  border-radius: 6px;
  white-space: nowrap;
}
.engine-badge.backend { color: #337eb4; background: rgba(84, 157, 218, 0.13); }
.engine-badge.device { color: #1a8a6e; background: rgba(52, 184, 148, 0.14); }
.priority-badge { color: var(--muted); background: var(--surface-soft); }
.edge-badge { color: var(--muted); background: var(--surface-soft); }
.rule-desc { margin: 6px 0 0; font-size: 11.5px; color: var(--muted); line-height: 1.6; }
.rule-device { margin: 7px 0 0; display: flex; align-items: center; gap: 6px; font-size: 10.5px; color: var(--muted); }
.rule-device .mono { color: var(--faint); font-size: 9px; }
.device-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--brand); }
.rule-flow {
  display: flex;
  align-items: stretch;
  gap: 10px;
  margin-top: 14px;
  flex-wrap: wrap;
}
.flow-block {
  border: 1px solid var(--line);
  background: var(--surface-soft);
  border-radius: 11px;
  padding: 10px 12px;
  flex: 1 1 180px;
  min-width: 0;
}
.flow-block.trigger { flex: 0.85 1 170px; }
.flow-label { margin: 0; font-size: 9px; letter-spacing: 0.05em; color: var(--faint); text-transform: uppercase; }
.flow-value { margin: 5px 0 0; font-size: 12.5px; font-weight: 650; color: var(--text); }
.flow-block ul { margin: 5px 0 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 5px 8px; }
.flow-block li { font-size: 11.5px; color: var(--text-soft); }
.flow-label.another { margin-top: 10px; }
.flow-block ul.false-actions li { opacity: 0.78; }
.flow-arrow { align-self: center; color: var(--faint); font-size: 19px; font-weight: 300; }
.rule-meta {
  margin-top: 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 14px;
  font-size: 10px;
  color: var(--faint);
}
.rule-meta span { display: inline-flex; align-items: center; gap: 4px; }
.rule-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 12px;
  flex: 0 0 128px;
}
.rule-switch { display: flex; flex-direction: column; align-items: flex-end; gap: 5px; }
.switch-caption { font-size: 10.5px; color: var(--brand-strong); font-weight: 600; }
.switch-caption.off { color: var(--muted); }
.rule-buttons { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
.rule-id { margin: auto 0 0; font-size: 9px; color: var(--faint); }
.log-list { display: flex; flex-direction: column; gap: 8px; }
.log-card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 13px;
}
.log-card.failed { border-color: rgba(230, 110, 110, 0.34); }
.log-status { color: #1aa17f; margin-top: 2px; flex-shrink: 0; }
.log-card.failed .log-status { color: #d56666; }
.log-body { min-width: 0; flex: 1; }
.log-top { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.log-top h3 { margin: 0; font-size: 12.5px; font-weight: 650; }
.log-time { margin-left: auto; font-size: 10px; color: var(--faint); white-space: nowrap; }
.log-sub { margin: 6px 0 0; font-size: 10.5px; color: var(--muted); }
.error-code { color: #c65858; }
.result-badge { padding: 3px 8px; border-radius: 99px; font-size: 10px; font-weight: 650; white-space: nowrap; }
.result-badge.ok { color: #178d6f; background: rgba(52, 184, 148, 0.13); }
.result-badge.fail { color: #c65353; background: rgba(229, 107, 107, 0.13); }
.log-detail { margin-top: 8px; }
.log-detail summary { cursor: pointer; color: var(--brand-strong); font-size: 10.5px; }
.log-detail pre {
  margin: 8px 0 0;
  padding: 10px;
  border-radius: 8px;
  background: var(--surface-soft);
  color: var(--text-soft);
  font-size: 10.5px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 220px;
  overflow: auto;
}
.log-pager { display: flex; justify-content: flex-end; padding-top: 4px; }
@container (max-width: 820px) {
  .stat-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .rule-card { flex-direction: column; }
  .rule-side { flex-basis: auto; width: 100%; flex-direction: row; align-items: center; flex-wrap: wrap; }
  .rule-switch { flex-direction: row; align-items: center; }
  .rule-id { margin: 0 auto 0 0; }
}
@media (max-width: 760px) {
  .hero-copy h2 { font-size: 24px; }
  .stat-row { grid-template-columns: 1fr 1fr; }
  .log-time { margin-left: 0; }
}
</style>
