import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import {
  api,
  type AutomationLogQuery,
  type RuleListQuery,
} from '@/services/api'
import { friendlyError, isUnauthorized } from '@/services/http'
import { parseAutomationLog, type AutomationLog, type AutomationRule, type WsEvent } from '@/types/contracts'
import { useAuthStore } from './auth'

function sortRules(rules: AutomationRule[]): AutomationRule[] {
  return [...rules].sort(
    (a, b) =>
      a.deviceId.localeCompare(b.deviceId) ||
      b.priority - a.priority ||
      a.name.localeCompare(b.name),
  )
}

export const useAutomationStore = defineStore('automation', () => {
  const auth = useAuthStore()
  const rules = ref<AutomationRule[]>([])
  const ruleTotal = ref(0)
  const rulesLoading = ref(false)
  const rulesLoaded = ref(false)
  const rulesError = ref<string | null>(null)
  const logs = ref<AutomationLog[]>([])
  const logTotal = ref(0)
  const logsLoading = ref(false)
  const logsLoaded = ref(false)
  const logsError = ref<string | null>(null)
  const mutating = ref(false)
  const togglingId = ref<string | null>(null)
  const deletingId = ref<string | null>(null)

  let ruleQuery: RuleListQuery = {}
  let logQuery: AutomationLogQuery = {}
  let rulesSeq = 0
  let logsSeq = 0

  watch(
    () => auth.sessionKey,
    () => reset(),
  )

  function reset() {
    rulesSeq++
    logsSeq++
    rules.value = []
    ruleTotal.value = 0
    rulesLoaded.value = false
    rulesLoading.value = false
    rulesError.value = null
    logs.value = []
    logTotal.value = 0
    logsLoaded.value = false
    logsLoading.value = false
    logsError.value = null
    mutating.value = false
    togglingId.value = null
    deletingId.value = null
  }

  async function loadRules(query: RuleListQuery = ruleQuery): Promise<void> {
    if (!auth.isAuthenticated) return
    ruleQuery = { ...query }
    const seq = ++rulesSeq
    rulesLoading.value = true
    rulesError.value = null
    try {
      const page = await api.getRules({ size: 100, ...query })
      if (seq !== rulesSeq) return
      rules.value = sortRules(page.items)
      ruleTotal.value = page.total
      rulesLoaded.value = true
      rulesLoading.value = false
    } catch (caught) {
      if (seq !== rulesSeq) return
      rulesLoading.value = false
      if (isUnauthorized(caught)) {
        await auth.expire('登录已过期，请重新登录')
        return
      }
      rulesError.value = friendlyError(caught)
    }
  }

  async function loadLogs(query: AutomationLogQuery = logQuery): Promise<void> {
    if (!auth.isAuthenticated) return
    logQuery = { ...query }
    const seq = ++logsSeq
    logsLoading.value = true
    logsError.value = null
    try {
      const page = await api.getAutomationLogs({ size: 50, ...query })
      if (seq !== logsSeq) return
      logs.value = page.items
      logTotal.value = page.total
      logsLoaded.value = true
      logsLoading.value = false
    } catch (caught) {
      if (seq !== logsSeq) return
      logsLoading.value = false
      if (isUnauthorized(caught)) {
        await auth.expire('登录已过期，请重新登录')
        return
      }
      logsError.value = friendlyError(caught)
    }
  }

  async function syncFromSnapshot(): Promise<void> {
    if (!auth.isAuthenticated) return
    await Promise.all([loadRules(), loadLogs()])
  }

  async function createRule(body: Record<string, unknown>): Promise<AutomationRule> {
    mutating.value = true
    try {
      const rule = await api.createRule(body)
      await loadRules()
      return rule
    } catch (caught) {
      if (isUnauthorized(caught)) await auth.expire('登录已过期，请重新登录')
      throw caught
    } finally {
      mutating.value = false
    }
  }

  async function updateRule(ruleId: string, body: Record<string, unknown>): Promise<AutomationRule> {
    mutating.value = true
    try {
      const rule = await api.updateRule(ruleId, body)
      await loadRules()
      return rule
    } catch (caught) {
      if (isUnauthorized(caught)) await auth.expire('登录已过期，请重新登录')
      throw caught
    } finally {
      mutating.value = false
    }
  }

  async function setRuleEnabled(rule: AutomationRule, enabled: boolean): Promise<AutomationRule> {
    if (togglingId.value !== null) throw new Error('另一条规则正在切换状态')
    togglingId.value = rule.ruleId
    try {
      const updated = await api.setRuleEnabled(rule.ruleId, enabled, rule.version)
      replaceRule(updated)
      return updated
    } catch (caught) {
      if (isUnauthorized(caught)) await auth.expire('登录已过期，请重新登录')
      // Conflict means another client changed the row: refresh and surface it.
      const status = (caught as { status?: number })?.status
      if (status === 409) await loadRules()
      throw caught
    } finally {
      togglingId.value = null
    }
  }

  async function deleteRule(rule: AutomationRule): Promise<void> {
    if (deletingId.value !== null) throw new Error('另一条规则正在删除')
    deletingId.value = rule.ruleId
    try {
      await api.deleteRule(rule.ruleId, rule.version)
      rules.value = rules.value.filter((item) => item.ruleId !== rule.ruleId)
      ruleTotal.value = Math.max(0, ruleTotal.value - 1)
    } catch (caught) {
      if (isUnauthorized(caught)) await auth.expire('登录已过期，请重新登录')
      const status = (caught as { status?: number })?.status
      if (status === 409) await loadRules()
      throw caught
    } finally {
      deletingId.value = null
    }
  }

  function replaceRule(rule: AutomationRule) {
    rules.value = sortRules(rules.value.map((item) => (item.ruleId === rule.ruleId ? rule : item)))
  }

  function applyLogEvent(event: WsEvent): void {
    let log: AutomationLog
    try {
      log = parseAutomationLog(event.data)
    } catch {
      return
    }
    if (!log.logId) return
    if (logs.value.some((item) => item.logId === log.logId)) return
    logs.value = [log, ...logs.value].slice(0, 200)
    logTotal.value += 1
  }

  return {
    rules,
    ruleTotal,
    rulesLoading,
    rulesLoaded,
    rulesError,
    logs,
    logTotal,
    logsLoading,
    logsLoaded,
    logsError,
    mutating,
    togglingId,
    deletingId,
    loadRules,
    loadLogs,
    syncFromSnapshot,
    createRule,
    updateRule,
    setRuleEnabled,
    deleteRule,
    replaceRule,
    applyLogEvent,
    reset,
  }
})
