<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useMessage } from 'naive-ui'
import {
  CircleCheck,
  CircleX,
  Clock3,
  RefreshCw,
  RotateCcw,
  ScrollText,
  ShieldCheck,
} from '@lucide/vue'
import type { OperationLogQuery } from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import { useOperationsStore } from '@/stores/operations'
import {
  auditActionLabel,
  formatDateTime,
  formatRelative,
  resourceTypeLabel,
} from '@/utils/format'

const auth = useAuthStore()
const operations = useOperationsStore()
const message = useMessage()

const ACTION_VALUES = [
  'LOGIN_SUCCESS',
  'LOGIN_FAILURE',
  'CREATE_COMMAND',
  'UPDATE_CONFIG',
  'CREATE_RULE',
  'UPDATE_RULE',
  'DELETE_RULE',
  'CREATE_USER',
  'UPDATE_USER',
]
const RESOURCE_VALUES = ['AUTH', 'COMMAND', 'DEVICE_CONFIG', 'AUTOMATION_RULE', 'USER']
const actionOptions = ACTION_VALUES.map((value) => ({ value, label: auditActionLabel(value) }))
const resourceOptions = RESOURCE_VALUES.map((value) => ({ value, label: resourceTypeLabel(value) }))
const pageSizeOptions = [20, 50, 100]

const filters = reactive({
  action: '',
  resourceType: '',
  result: '',
  userId: '',
  from: '',
  to: '',
})
const pageSize = ref(operations.size || 20)

const activeFilterCount = computed(
  () =>
    [
      filters.action,
      filters.resourceType,
      filters.result,
      filters.userId.trim(),
      filters.from,
      filters.to,
    ].filter(Boolean).length,
)
const totalPages = computed(() => Math.max(1, operations.totalPages))
const failuresOnPage = computed(
  () => operations.logs.filter((log) => log.result === 'FAILURE').length,
)
const successOnPage = computed(
  () => operations.logs.filter((log) => log.result === 'SUCCESS').length,
)
const isRefreshing = computed(() => operations.loading && operations.loaded)

function instantOf(value: string): string | null {
  if (!value) return null
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

function buildQuery(page: number): OperationLogQuery {
  const query: OperationLogQuery = { page, size: pageSize.value }
  if (filters.action) query.action = filters.action
  if (filters.resourceType) query.resourceType = filters.resourceType
  if (filters.result) query.result = filters.result
  if (filters.userId.trim()) query.userId = filters.userId.trim()
  const from = instantOf(filters.from)
  const to = instantOf(filters.to)
  if (from) query.from = from
  if (to) query.to = to
  return query
}

function validateFilters(): boolean {
  if (filters.userId.trim() && !/^\d+$/.test(filters.userId.trim())) {
    message.warning('用户 ID 必须是数字')
    return false
  }
  if ((filters.from && !instantOf(filters.from)) || (filters.to && !instantOf(filters.to))) {
    message.warning('时间范围格式不正确')
    return false
  }
  const from = instantOf(filters.from)
  const to = instantOf(filters.to)
  if (from && to && from > to) {
    message.warning('开始时间不能晚于结束时间')
    return false
  }
  return true
}

async function load(page = operations.page, notify = false) {
  if (!auth.isAdmin) return
  if (!validateFilters()) return
  await operations.load(buildQuery(page))
  if (operations.error) {
    message.error(operations.error)
  } else if (notify) {
    message.success('操作日志已刷新')
  }
}

function search() {
  void load(1)
}

function resetFilters() {
  filters.action = ''
  filters.resourceType = ''
  filters.result = ''
  filters.userId = ''
  filters.from = ''
  filters.to = ''
  void load(1)
}

function changePage(page: number) {
  if (page !== operations.page) void load(page)
}

function detailJson(detail: unknown): string {
  if (detail === null || detail === undefined) return '无附加详情'
  try {
    return JSON.stringify(detail, null, 2) ?? '无附加详情'
  } catch {
    return String(detail)
  }
}

function requestLine(method: string | null, path: string | null): string {
  const parts = [method, path].filter(Boolean)
  return parts.length ? parts.join(' ') : '—'
}

onMounted(() => {
  if (!auth.isAdmin) return
  pageSize.value = operations.size || 20
  void load(1)
})
</script>

<template>
  <div class="page audit-page">
    <section class="audit-hero">
      <div class="hero-copy">
        <p class="eyebrow"><ShieldCheck :size="13" /> ADMIN AUDIT TRAIL</p>
        <h2>每一次操作，都有迹可循</h2>
        <p>
          查看登录、配置变更、自动化规则编辑与设备指令的审计记录。
          审计日志只追加、不修改，只有管理员账户可以访问。
        </p>
      </div>
      <div class="hero-actions">
        <n-button secondary :loading="isRefreshing" :disabled="!auth.isAdmin" @click="load(operations.page, true)">
          <template #icon><RefreshCw :size="15" /></template>刷新日志
        </n-button>
      </div>
    </section>

    <section v-if="!auth.isAdmin" class="card no-access">
      <span class="no-access-icon"><ShieldCheck :size="26" /></span>
      <h3>仅管理员可查看操作日志</h3>
      <p>当前账户没有 ADMIN 权限。如果你认为这是误判，请联系管理员。</p>
    </section>

    <template v-else>
      <section class="stat-row" aria-label="操作审计统计">
        <div class="stat-card">
          <span class="stat-icon mint"><ScrollText :size="19" /></span>
          <div><strong>{{ operations.total }}</strong><span>匹配记录</span></div>
        </div>
        <div class="stat-card">
          <span class="stat-icon sky"><Clock3 :size="19" /></span>
          <div><strong>{{ operations.page }} <small>/ {{ totalPages }}</small></strong><span>当前页 / 总页数</span></div>
        </div>
        <div class="stat-card">
          <span class="stat-icon green"><CircleCheck :size="19" /></span>
          <div><strong>{{ successOnPage }}</strong><span>本页成功记录</span></div>
        </div>
        <div class="stat-card">
          <span class="stat-icon red"><CircleX :size="19" /></span>
          <div><strong>{{ failuresOnPage }}</strong><span>本页失败记录</span></div>
        </div>
      </section>

      <section class="card filter-card" aria-label="操作日志筛选">
        <div class="filter-head">
          <div>
            <h3 class="card-title">筛选审计记录</h3>
            <p class="card-subtitle">所有条件由服务端筛选，分页结果按时间倒序返回。</p>
          </div>
          <span v-if="activeFilterCount" class="filter-badge">{{ activeFilterCount }} 个筛选条件</span>
        </div>

        <form class="filter-grid" @submit.prevent="search">
          <label class="filter-field">
            <span>动作类型</span>
            <select v-model="filters.action" aria-label="按动作类型筛选">
              <option value="">全部动作</option>
              <option v-for="item in actionOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
            </select>
          </label>
          <label class="filter-field">
            <span>资源类型</span>
            <select v-model="filters.resourceType" aria-label="按资源类型筛选">
              <option value="">全部资源</option>
              <option v-for="item in resourceOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
            </select>
          </label>
          <label class="filter-field">
            <span>执行结果</span>
            <select v-model="filters.result" aria-label="按执行结果筛选">
              <option value="">全部结果</option>
              <option value="SUCCESS">成功</option>
              <option value="FAILURE">失败</option>
            </select>
          </label>
          <label class="filter-field">
            <span>操作用户 ID</span>
            <input v-model="filters.userId" type="text" inputmode="numeric" placeholder="例如 1" aria-label="按操作用户 ID 筛选" />
          </label>
          <label class="filter-field">
            <span>开始时间 <small>本机时区</small></span>
            <input v-model="filters.from" type="datetime-local" aria-label="记录开始时间" />
          </label>
          <label class="filter-field">
            <span>结束时间 <small>本机时区</small></span>
            <input v-model="filters.to" type="datetime-local" aria-label="记录结束时间" />
          </label>
          <div class="filter-actions">
            <n-button attr-type="submit" type="primary">
              查询
            </n-button>
            <n-button attr-type="button" secondary :disabled="operations.loading" @click="resetFilters">
              <template #icon><RotateCcw :size="14" /></template>重置
            </n-button>
          </div>
        </form>
      </section>

      <section class="card logs-card" aria-label="操作日志列表">
        <header class="logs-head">
          <div>
            <h3 class="card-title">审计记录</h3>
            <p class="card-subtitle">点击任意一行展开请求上下文、资源 ID 与详情 JSON。</p>
          </div>
          <label class="size-picker">
            <span>每页</span>
            <select v-model.number="pageSize" :disabled="operations.loading" aria-label="每页显示数量" @change="load(1)">
              <option v-for="size in pageSizeOptions" :key="size" :value="size">{{ size }} 条</option>
            </select>
          </label>
        </header>

        <div v-if="operations.error" class="inline-note danger audit-error" role="alert">
          <span>{{ operations.error }}</span>
          <button type="button" class="retry-link" @click="load(operations.page)">重试</button>
        </div>

        <div v-if="operations.loading && !operations.loaded" class="empty-panel">
          <span class="empty-icon"><ScrollText :size="28" /></span>
          <p>正在读取操作审计记录…</p>
        </div>
        <div v-else-if="!operations.logs.length" class="empty-panel">
          <span class="empty-icon"><ShieldCheck :size="28" /></span>
          <h3>{{ activeFilterCount ? '没有符合筛选条件的记录' : '还没有操作审计记录' }}</h3>
          <p>{{ activeFilterCount ? '尝试放宽筛选条件，或重置后重新查询。' : '用户登录、设备配置与自动化规则的成功和失败操作都会记录在这里。' }}</p>
          <button v-if="activeFilterCount" type="button" class="text-link" @click="resetFilters">清除全部筛选</button>
        </div>
        <div v-else class="audit-list" :class="{ refreshing: operations.loading }">
          <details v-for="log in operations.logs" :key="log.id" class="audit-item" :class="{ failed: log.result === 'FAILURE' }">
            <summary class="audit-summary">
              <span class="col time">
                <strong>{{ formatDateTime(log.createdAt) }}</strong>
                <small>{{ formatRelative(log.createdAt) }}</small>
              </span>
              <span class="col actor">
                <strong>{{ log.username }}</strong>
                <small>{{ log.userId === null ? '匿名 / 系统' : `用户 #${log.userId}` }}</small>
              </span>
              <span class="col action">
                <strong>{{ auditActionLabel(log.action) }}</strong>
                <small class="mono">{{ log.action }}</small>
              </span>
              <span class="col resource">
                <strong>{{ resourceTypeLabel(log.resourceType) }}</strong>
                <small class="mono">{{ log.resourceId ? `${log.resourceId.slice(0, 16)}${log.resourceId.length > 16 ? '…' : ''}` : '—' }}</small>
              </span>
              <span class="col result">
                <span class="result-pill" :class="log.result === 'SUCCESS' ? 'ok' : 'fail'">
                  <CircleCheck v-if="log.result === 'SUCCESS'" :size="12" />
                  <CircleX v-else :size="12" />
                  {{ log.result === 'SUCCESS' ? '成功' : '失败' }}
                </span>
                <small v-if="log.errorCode" class="error-code mono">{{ log.errorCode }}</small>
              </span>
              <span class="chev" aria-hidden="true"></span>
            </summary>
            <div class="audit-detail">
              <dl class="detail-grid">
                <div><dt>记录 ID</dt><dd class="mono">{{ log.id }}</dd></div>
                <div><dt>用户 ID</dt><dd class="mono">{{ log.userId ?? '—' }}</dd></div>
                <div><dt>资源类型</dt><dd>{{ resourceTypeLabel(log.resourceType) }} <span class="mono muted">{{ log.resourceType }}</span></dd></div>
                <div><dt>资源 ID</dt><dd class="mono break">{{ log.resourceId ?? '—' }}</dd></div>
                <div><dt>HTTP 请求</dt><dd class="mono break">{{ requestLine(log.method, log.path) }}</dd></div>
                <div><dt>来源 IP</dt><dd class="mono">{{ log.ipAddress ?? '—' }}</dd></div>
                <div><dt>请求追踪 ID</dt><dd class="mono break">{{ log.requestId ?? '—' }}</dd></div>
                <div><dt>错误码</dt><dd class="mono">{{ log.errorCode ?? '—' }}</dd></div>
                <div><dt>发生时间</dt><dd>{{ formatDateTime(log.createdAt) }}</dd></div>
              </dl>
              <div class="detail-json">
                <p class="detail-json-label">DETAIL JSON</p>
                <pre>{{ detailJson(log.detail) }}</pre>
              </div>
            </div>
          </details>
        </div>

        <footer v-if="operations.total > 0" class="pager">
          <span>第 {{ operations.page }} / {{ totalPages }} 页 · 共 {{ operations.total }} 条记录</span>
          <n-pagination
            v-if="totalPages > 1"
            :page="operations.page"
            :page-count="totalPages"
            :disabled="operations.loading"
            @update:page="changePage"
          />
        </footer>
      </section>
    </template>
  </div>
</template>

<style scoped>
.audit-page { display: flex; flex-direction: column; gap: 16px; container-type: inline-size; }
.audit-hero { display: flex; justify-content: space-between; align-items: flex-end; gap: 22px; flex-wrap: wrap; padding: 4px 2px 2px; }
.hero-copy .eyebrow { display: inline-flex; align-items: center; gap: 6px; margin: 0; color: var(--brand-strong); font-size: 10px; }
.hero-copy h2 { margin: 8px 0 8px; font-size: 28px; line-height: 1.25; letter-spacing: -0.035em; font-weight: 720; }
.hero-copy p:last-child { margin: 0; max-width: 640px; color: var(--muted); font-size: 12px; line-height: 1.8; }
.hero-actions { display: flex; gap: 8px; flex-shrink: 0; }
.no-access { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 48px 24px; text-align: center; }
.no-access h3 { margin: 4px 0 0; font-size: 16px; }
.no-access p { margin: 0; color: var(--muted); font-size: 12px; }
.no-access-icon { width: 58px; height: 58px; display: grid; place-items: center; border-radius: 18px; background: var(--surface-soft); color: var(--brand-strong); }
.stat-row { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.stat-card { display: flex; align-items: center; gap: 12px; background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-md); padding: 14px 16px; box-shadow: var(--shadow-card); }
.stat-icon { width: 38px; height: 38px; flex: 0 0 auto; border-radius: 12px; display: grid; place-items: center; }
.stat-icon.mint { background: rgba(52, 211, 177, 0.12); color: #1ba98c; }
.stat-icon.sky { background: rgba(92, 168, 230, 0.13); color: #3a8dc9; }
.stat-icon.green { background: rgba(52, 184, 148, 0.12); color: #1aa17f; }
.stat-icon.red { background: rgba(229, 107, 107, 0.12); color: #cc6666; }
.stat-card strong { display: block; font-size: 21px; line-height: 1.15; font-weight: 700; letter-spacing: -0.03em; }
.stat-card strong small { font-size: 12px; font-weight: 500; color: var(--muted); }
.stat-card span:not(.stat-icon) { display: block; margin-top: 3px; font-size: 10px; color: var(--muted); }
.filter-card { padding: 18px 20px; }
.filter-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.filter-badge { font-size: 10px; white-space: nowrap; padding: 4px 8px; border-radius: 99px; color: var(--brand-strong); background: color-mix(in srgb, var(--brand) 12%, transparent); }
.filter-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px 12px; margin-top: 14px; align-items: end; }
.filter-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.filter-field > span { display: flex; align-items: baseline; gap: 5px; font-size: 10.5px; color: var(--text-soft); font-weight: 600; }
.filter-field > span small { font-weight: 400; color: var(--faint); font-size: 9px; }
.filter-field select,
.filter-field input {
  width: 100%;
  height: 34px;
  border: 1px solid var(--line);
  border-radius: 9px;
  background: var(--surface-soft);
  color: var(--text);
  padding: 0 8px;
  font-size: 11px;
  outline: none;
  color-scheme: light dark;
}
.filter-field select:focus,
.filter-field input:focus { border-color: var(--brand); }
.filter-actions { display: flex; gap: 7px; align-items: center; grid-column: span 2; justify-content: flex-end; }
.logs-card { padding: 0; overflow: hidden; }
.logs-head { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 16px 18px; border-bottom: 1px solid var(--line); }
.size-picker { display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; font-size: 10.5px; color: var(--muted); }
.size-picker select { height: 30px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface-soft); color: var(--text); font-size: 10.5px; padding: 0 8px; }
.audit-error { margin: 12px 18px 0; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.retry-link, .text-link { border: 0; background: transparent; color: var(--brand-strong); font-size: 11px; cursor: pointer; }
.empty-panel { padding: 55px 24px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 8px; color: var(--muted); }
.empty-panel h3 { margin: 3px 0 0; font-size: 15px; color: var(--text); }
.empty-panel p { margin: 0; font-size: 11.5px; }
.empty-icon { display: grid; place-items: center; width: 60px; height: 60px; border-radius: 18px; color: var(--brand-strong); background: var(--surface-soft); }
.audit-list { transition: opacity 140ms ease; }
.audit-list.refreshing { opacity: 0.55; pointer-events: none; }
.audit-item { border-bottom: 1px solid var(--line); }
.audit-item:last-child { border-bottom: 0; }
.audit-item.failed { box-shadow: inset 3px 0 0 rgba(229, 107, 107, 0.55); }
.audit-summary { display: grid; grid-template-columns: 1.2fr 1fr 1.2fr 1.15fr 0.9fr 10px; gap: 12px; align-items: center; padding: 13px 18px; cursor: pointer; list-style: none; }
.audit-summary::-webkit-details-marker { display: none; }
.audit-summary:hover { background: var(--surface-soft); }
.audit-item[open] .audit-summary { background: var(--surface-soft); }
.col { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.col strong { font-size: 11.5px; line-height: 1.45; font-weight: 620; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.col small { font-size: 9.5px; line-height: 1.4; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.col.time strong { font-weight: 560; }
.result-pill { display: inline-flex; align-items: center; gap: 4px; width: fit-content; padding: 3px 8px; border-radius: 99px; font-size: 10px; font-weight: 650; white-space: nowrap; }
.result-pill.ok { color: #178d6f; background: rgba(52, 184, 148, 0.13); }
.result-pill.fail { color: #c65353; background: rgba(229, 107, 107, 0.15); }
.error-code { color: #c65858; white-space: normal !important; overflow-wrap: anywhere; }
.chev { width: 7px; height: 7px; border-right: 1.5px solid var(--faint); border-bottom: 1.5px solid var(--faint); transform: rotate(45deg); transition: transform 150ms ease; }
.audit-item[open] .chev { transform: rotate(225deg); }
.audit-detail { border-top: 1px dashed var(--line); padding: 14px 18px 18px; background: var(--surface-soft); }
.detail-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px 20px; margin: 0; }
.detail-grid div { min-width: 0; }
.detail-grid dt { margin: 0 0 2px; font-size: 9px; color: var(--faint); text-transform: uppercase; letter-spacing: 0.04em; }
.detail-grid dd { margin: 0; font-size: 10.5px; color: var(--text-soft); line-height: 1.5; }
.detail-grid .break { overflow-wrap: anywhere; }
.muted { color: var(--faint); }
.detail-json { margin-top: 12px; }
.detail-json-label { margin: 0 0 5px; font-size: 8.5px; color: var(--faint); letter-spacing: 0.1em; font-weight: 700; }
.detail-json pre { margin: 0; padding: 11px 12px; border-radius: 9px; border: 1px solid var(--line); background: var(--surface); color: var(--text-soft); font-size: 10.5px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; max-height: 240px; overflow: auto; }
.pager { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; padding: 13px 18px; border-top: 1px solid var(--line); font-size: 10.5px; color: var(--muted); }
@container (max-width: 1000px) {
  .stat-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .filter-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .filter-actions { grid-column: span 3; }
  .audit-summary { grid-template-columns: 1fr 1fr 1.2fr 0.9fr 10px; }
  .col.resource { display: none; }
}
@container (max-width: 680px) {
  .filter-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .filter-actions { grid-column: span 2; }
  .audit-summary { grid-template-columns: 1fr 1.2fr 0.9fr 10px; }
  .col.actor { display: none; }
  .detail-grid { grid-template-columns: 1fr; }
}
@media (max-width: 760px) {
  .hero-copy h2 { font-size: 24px; }
}
</style>
