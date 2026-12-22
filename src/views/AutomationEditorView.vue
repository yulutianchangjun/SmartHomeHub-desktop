<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useMessage } from 'naive-ui'
import {
  ArrowLeft,
  Bot,
  ChevronRight,
  CircleCheck,
  CircleX,
  Info,
  Plus,
  Save,
  Timer,
  Trash2,
  TriangleAlert,
} from '@lucide/vue'
import { friendlyError } from '@/services/http'
import { useAutomationStore } from '@/stores/automation'
import { useDevicesStore } from '@/stores/devices'
import type { MetricKey } from '@/types/contracts'
import {
  ACTION_OPTIONS,
  actionToRow,
  defaultActionValue,
  describeRuleCondition,
  isActionKey,
  newActionRow,
  operatorOptions,
  rowToAction,
  type ActionKey,
  type ActionOption,
  type ActionRow,
} from '@/utils/automation'
import {
  METRIC_ORDER,
  displayMetricUnit,
  engineLabel,
  metricColor,
  metricLabel,
} from '@/utils/format'

type EngineValue = 'BACKEND' | 'DEVICE'
type ActionTarget = 'onTrue' | 'onFalse'

const METRIC_DEFAULT: Record<MetricKey, number> = {
  temperature: 30,
  humidity: 70,
  pressure: 1013,
  illuminance: 300,
  presence: 0,
}

const route = useRoute()
const router = useRouter()
const message = useMessage()
const automation = useAutomationStore()
const devices = useDevicesStore()

const editingId = computed(() => (typeof route.params.ruleId === 'string' ? route.params.ruleId : ''))
const isEdit = computed(() => editingId.value !== '')
const editing = computed(() => automation.rules.find((rule) => rule.ruleId === editingId.value))
const notFound = ref(false)
const initializing = ref(true)
const submitting = ref(false)
const errors = ref<string[]>([])

// Basic fields
const deviceId = ref('')
const name = ref('')
const description = ref('')
const engine = ref<EngineValue>('BACKEND')
const enabled = ref(true)
const priority = ref<number | null>(100)
const cooldownMs = ref<number | null>(0)

// Trigger fields
const metric = ref<MetricKey>('temperature')
const operator = ref('gt')
const numericValue = ref<number | null>(30)
const presenceValue = ref(true)
const hysteresis = ref<number | null>(0)

// Action rows
const onTrueRows = ref<ActionRow[]>([newActionRow('fan.setPower')])
const onFalseRows = ref<ActionRow[]>([])

const currentView = computed(() => (deviceId.value ? devices.viewFor(deviceId.value) : undefined))
const opOptions = computed(() => operatorOptions(metric.value))
const showHysteresis = computed(
  () => metric.value !== 'presence' && operator.value !== 'eq' && operator.value !== 'ne',
)

const allowedActionOptions = computed<ActionOption[]>(() => {
  const view = currentView.value
  if (!view) return ACTION_OPTIONS
  return ACTION_OPTIONS.filter((option) => isActionAllowed(option.key))
})

const conditionPreview = computed(() => {
  const conditionValue = metric.value === 'presence' ? presenceValue.value : (numericValue.value ?? 0)
  return describeRuleCondition(
    { metric: metric.value },
    {
      operator: operator.value,
      value: conditionValue,
      hysteresis: showHysteresis.value ? hysteresis.value : null,
    },
  )
})

const engineHelp = computed(() =>
  engine.value === 'DEVICE'
    ? '规则会下发到设备，在本机离线也能执行；仅支持设备已启用的能力。'
    : '规则在服务端评估遥测后执行；设备离线时不会产生新的触发。',
)

function isActionAllowed(key: ActionKey): boolean {
  const view = currentView.value
  if (!view) return true
  const dot = key.indexOf('.')
  const component = key.slice(0, dot)
  const action = key.slice(dot + 1)
  return view.capabilities.some((cap) => cap.enabled && cap.component === component && cap.action === action)
}

function actionLabel(key: ActionKey): string {
  return ACTION_OPTIONS.find((option) => option.key === key)?.label ?? key
}

function rowsFor(target: ActionTarget): ActionRow[] {
  return target === 'onTrue' ? onTrueRows.value : onFalseRows.value
}

function addRow(target: ActionTarget) {
  const rows = rowsFor(target)
  if (rows.length >= 8) return
  const options = allowedActionOptions.value
  if (!options.length) {
    message.warning('当前设备没有启用可用于自动化的动作能力')
    return
  }
  const used = new Set(rows.map((row) => row.key))
  const next = options.find((option) => !used.has(option.key)) ?? options[0]
  rows.push(newActionRow(next.key))
}

function removeRow(target: ActionTarget, index: number) {
  if (target === 'onTrue' && onTrueRows.value.length <= 1) return
  rowsFor(target).splice(index, 1)
}

function onActionKeyChange(row: ActionRow, event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (!isActionKey(value)) return
  row.key = value
  row.value = defaultActionValue(value)
}

function onBrightnessInput(row: ActionRow, event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(value)) row.value = Math.max(0, Math.min(100, Math.round(value)))
}

function onColorInput(row: ActionRow, event: Event) {
  row.value = (event.target as HTMLInputElement).value
}

function toggleActionPower(row: ActionRow) {
  row.value = row.value !== true
}

function handleMetricChange() {
  if (metric.value === 'presence') {
    operator.value = 'eq'
    presenceValue.value = true
    numericValue.value = null
  } else {
    operator.value = 'gt'
    numericValue.value = METRIC_DEFAULT[metric.value]
  }
  hysteresis.value = null
  errors.value = []
}

function handleOperatorChange() {
  if (metric.value === 'presence') {
    if (operator.value !== 'eq' && operator.value !== 'ne') operator.value = 'eq'
  } else if (operator.value === 'eq' || operator.value === 'ne') {
    hysteresis.value = null
  }
}

function hydrate(rule: typeof editing.value) {
  if (!rule) return
  deviceId.value = rule.deviceId
  name.value = rule.name
  description.value = rule.description ?? ''
  engine.value = rule.engine === 'DEVICE' ? 'DEVICE' : 'BACKEND'
  enabled.value = rule.enabled
  priority.value = rule.priority
  cooldownMs.value = rule.cooldownMs ?? 0
  metric.value = METRIC_ORDER.includes(rule.trigger.metric as MetricKey)
    ? (rule.trigger.metric as MetricKey)
    : 'temperature'
  operator.value = rule.condition.operator
  presenceValue.value = rule.condition.value === true
  numericValue.value =
    metric.value === 'presence' ? null : Number(rule.condition.value)
  hysteresis.value = rule.condition.hysteresis ?? 0
  onTrueRows.value = rule.onTrue.flatMap((action) => {
    const row = actionToRow(action)
    return row ? [row] : []
  })
  onFalseRows.value = rule.onFalse.flatMap((action) => {
    const row = actionToRow(action)
    return row ? [row] : []
  })
  if (!onTrueRows.value.length) onTrueRows.value = [newActionRow('fan.setPower')]
  void loadCapabilities(rule.deviceId)
}

async function loadCapabilities(id: string) {
  if (!id) return
  await devices.loadDetail(id)
}

async function onDeviceChange() {
  await loadCapabilities(deviceId.value)
  if (!isEdit.value) {
    const options = allowedActionOptions.value
    if (options.length) {
      onTrueRows.value = [newActionRow(options[0].key)]
      onFalseRows.value = []
    }
  }
  errors.value = []
}

function buildCondition(): Record<string, unknown> {
  if (metric.value === 'presence') {
    return { operator: operator.value, value: presenceValue.value }
  }
  const condition: Record<string, unknown> = {
    operator: operator.value,
    value: numericValue.value,
  }
  if (showHysteresis.value && hysteresis.value !== null && hysteresis.value > 0) {
    condition.hysteresis = hysteresis.value
  }
  return condition
}

function validate(): string[] {
  const list: string[] = []
  if (!deviceId.value) list.push('请选择一台设备')
  const trimmedName = name.value.trim()
  if (!trimmedName) list.push('规则名称不能为空')
  if (trimmedName.length > 80) list.push('规则名称不能超过 80 个字符')
  if (description.value.length > 500) list.push('描述不能超过 500 个字符')
  if (priority.value === null || !Number.isInteger(priority.value) || priority.value < 0 || priority.value > 1000) {
    list.push('优先级必须是 0–1000 的整数')
  }
  if (
    cooldownMs.value === null ||
    !Number.isInteger(cooldownMs.value) ||
    cooldownMs.value < 0 ||
    cooldownMs.value > 3_600_000
  ) {
    list.push('冷却时间必须是 0–3600000 毫秒的整数')
  }

  if (metric.value === 'presence') {
    if (operator.value !== 'eq' && operator.value !== 'ne') list.push('人体存在仅支持“等于”或“不等于”')
  } else {
    if (numericValue.value === null || !Number.isFinite(numericValue.value)) {
      list.push('请输入有效的触发阈值')
    }
    if (showHysteresis.value) {
      if (
        hysteresis.value === null ||
        !Number.isFinite(hysteresis.value) ||
        hysteresis.value < 0 ||
        hysteresis.value > 100000
      ) {
        list.push('回差必须在 0–100000 之间')
      }
    }
  }

  if (onTrueRows.value.length < 1 || onTrueRows.value.length > 8) {
    list.push('触发动作需要 1–8 条')
  }
  if (onFalseRows.value.length > 8) list.push('恢复动作最多 8 条')

  for (const [label, rows] of [
    ['触发动作', onTrueRows.value],
    ['恢复动作', onFalseRows.value],
  ] as const) {
    rows.forEach((row, index) => {
      if (!isActionAllowed(row.key)) {
        list.push(`${label} ${index + 1}：${actionLabel(row.key)} 当前设备未启用`)
      }
      if (rowToAction(row) === null) list.push(`${label} ${index + 1}：动作参数不完整或无效`)
      if (row.key === 'ambient_light.setBrightness') {
        const value = Number(row.value)
        if (!Number.isInteger(value) || value < 0 || value > 100) {
          list.push(`${label} ${index + 1}：亮度必须是 0–100 的整数`)
        }
      }
    })
  }
  return [...new Set(list)]
}

function actionsOf(rows: ActionRow[]): unknown[] {
  return rows.flatMap((row) => {
    const action = rowToAction(row)
    return action ? [action] : []
  })
}

async function submit() {
  if (submitting.value || automation.mutating) return
  errors.value = validate()
  if (errors.value.length) {
    message.warning('请先修正表单中的问题')
    return
  }
  const falseActions = actionsOf(onFalseRows.value)
  const body: Record<string, unknown> = {
    deviceId: deviceId.value,
    name: name.value.trim(),
    description: description.value.trim() || null,
    engine: engine.value,
    enabled: enabled.value,
    priority: priority.value,
    trigger: { metric: metric.value },
    condition: buildCondition(),
    onTrue: actionsOf(onTrueRows.value),
    onFalse: falseActions.length ? falseActions : null,
    cooldownMs: cooldownMs.value,
  }
  if (isEdit.value && editing.value) body.version = editing.value.version

  submitting.value = true
  try {
    if (isEdit.value && editing.value) {
      await automation.updateRule(editing.value.ruleId, body)
      message.success('规则已保存')
    } else {
      await automation.createRule(body)
      message.success('规则已创建')
    }
    await router.push({ name: 'automation' })
  } catch (caught) {
    const text = friendlyError(caught)
    errors.value = [text]
    message.error(text)
  } finally {
    submitting.value = false
  }
}

async function initialize() {
  initializing.value = true
  try {
    if (!devices.devices.length) await devices.loadDevices()
    if (isEdit.value) {
      if (!automation.rulesLoaded) await automation.loadRules({ size: 100 })
      if (!editing.value) {
        notFound.value = true
        return
      }
      hydrate(editing.value)
    } else {
      deviceId.value = devices.selectedId ?? devices.devices[0]?.deviceId ?? ''
      await loadCapabilities(deviceId.value)
      const options = allowedActionOptions.value
      onTrueRows.value = [newActionRow(options[0]?.key ?? 'fan.setPower')]
    }
  } finally {
    initializing.value = false
  }
}

onMounted(() => {
  void initialize()
})
</script>

<template>
  <div class="page editor-page">
    <button type="button" class="back-link" @click="router.push({ name: 'automation' })">
      <ArrowLeft :size="15" /> 返回规则列表
    </button>

    <section class="editor-hero">
      <div>
        <p class="eyebrow">{{ isEdit ? 'EDIT RULE' : 'NEW RULE' }}</p>
        <h2>{{ isEdit ? '编辑自动化规则' : '创建自动化规则' }}</h2>
        <p>把传感器的条件与执行动作连成一条清晰的链路。</p>
      </div>
      <span v-if="isEdit && editing" class="version-chip mono">rule v{{ editing.version }}</span>
    </section>

    <div v-if="initializing" class="card empty-panel"><p>正在准备规则编辑器…</p></div>
    <div v-else-if="notFound" class="card empty-panel">
      <span class="empty-icon"><Bot :size="30" /></span>
      <h3>没有找到这条规则</h3>
      <p>它可能已被删除，或规则列表尚未刷新。</p>
      <n-button type="primary" @click="router.push({ name: 'automation' })">返回规则列表</n-button>
    </div>

    <form v-else class="editor-layout" @submit.prevent="submit">
      <div class="editor-main">
        <!-- Basic -->
        <section class="card editor-card">
          <div class="card-head">
            <div>
              <h3 class="card-title">基本信息</h3>
              <p class="card-subtitle">名称、设备与评估引擎。</p>
            </div>
            <span class="step-number">01</span>
          </div>
          <div class="field-grid">
            <label class="field span-2">
              <span class="field-label">规则名称 <em>*</em></span>
              <n-input v-model:value="name" placeholder="例如：高温自动开启风扇" :maxlength="80" show-count />
            </label>
            <label class="field">
              <span class="field-label">设备 <em>*</em></span>
              <select v-model="deviceId" class="native-select" :disabled="isEdit" @change="onDeviceChange">
                <option value="" disabled>选择设备</option>
                <option v-for="item in devices.devices" :key="item.deviceId" :value="item.deviceId">
                  {{ item.name }} · {{ item.deviceId }}
                </option>
              </select>
              <small v-if="isEdit" class="field-hint">编辑时不能更换归属设备，请新建规则。</small>
            </label>
            <label class="field">
              <span class="field-label">评估引擎</span>
              <select v-model="engine" class="native-select">
                <option value="BACKEND">云端 · BACKEND</option>
                <option value="DEVICE">设备本地 · DEVICE</option>
              </select>
              <small class="field-hint">{{ engineHelp }}</small>
            </label>
            <label class="field span-2">
              <span class="field-label">描述 <small>可选</small></span>
              <textarea v-model="description" class="native-textarea" rows="2" maxlength="500" placeholder="说明这条规则的用途…"></textarea>
            </label>
            <label class="field">
              <span class="field-label">优先级</span>
              <n-input-number v-model:value="priority" :min="0" :max="1000" :step="10" style="width: 100%">
                <template #suffix>P</template>
              </n-input-number>
              <small class="field-hint">数值越大越先评估（0–1000）。</small>
            </label>
            <label class="field">
              <span class="field-label">冷却时间（毫秒）</span>
              <n-input-number v-model:value="cooldownMs" :min="0" :max="3600000" :step="1000" style="width: 100%">
                <template #suffix>ms</template>
              </n-input-number>
              <small class="field-hint">触发后的冷却期内不重复执行；0 表示不设冷却。</small>
            </label>
            <div class="field span-2 inline-field">
              <div>
                <span class="field-label">启用规则</span>
                <small class="field-hint">{{ enabled ? '保存后立即参与评估。' : '保存为草稿，不参与评估。' }}</small>
              </div>
              <n-switch v-model:value="enabled" />
            </div>
          </div>
        </section>

        <!-- Trigger -->
        <section class="card editor-card">
          <div class="card-head">
            <div>
              <h3 class="card-title">触发条件</h3>
              <p class="card-subtitle">当环境读数越过阈值时，形成一次触发边沿。</p>
            </div>
            <span class="step-number">02</span>
          </div>
          <div class="condition-builder">
            <div class="metric-picker">
              <span class="field-label">监测指标</span>
              <div class="metric-options">
                <button
                  v-for="key in METRIC_ORDER"
                  :key="key"
                  type="button"
                  class="metric-chip"
                  :class="{ active: metric === key }"
                  :style="{ '--metric': metricColor(key) }"
                  @click="metric = key; handleMetricChange()"
                >
                  <span class="metric-dot"></span>{{ metricLabel(key) }}
                </button>
              </div>
            </div>
            <div class="condition-grid">
              <label class="field">
                <span class="field-label">比较运算</span>
                <select v-model="operator" class="native-select" @change="handleOperatorChange">
                  <option v-for="option in opOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
                </select>
              </label>
              <label v-if="metric === 'presence'" class="field">
                <span class="field-label">判断值</span>
                <select v-model="presenceValue" class="native-select">
                  <option :value="true">有人</option>
                  <option :value="false">无人</option>
                </select>
              </label>
              <label v-else class="field">
                <span class="field-label">阈值</span>
                <div class="unit-input">
                  <n-input-number v-model:value="numericValue" :step="1" style="width: 100%" />
                  <span>{{ displayMetricUnit(metric) }}</span>
                </div>
              </label>
              <label v-if="showHysteresis" class="field">
                <span class="field-label">回差 <small>可选</small></span>
                <div class="unit-input">
                  <n-input-number v-model:value="hysteresis" :min="0" :max="100000" :step="0.5" style="width: 100%" />
                  <span>{{ displayMetricUnit(metric) }}</span>
                </div>
              </label>
            </div>
            <div class="condition-preview">
              <span class="preview-label"><ChevronRight :size="13" /> 规则预览</span>
              <strong>{{ conditionPreview }}</strong>
              <span v-if="showHysteresis" class="preview-note">
                回差会让条件在越过阈值并回落到阈值附近后才复位，避免临界值反复触发。
              </span>
              <span v-else-if="metric !== 'presence'" class="preview-note">
                等于 / 不等于 为精确比较，不支持回差。
              </span>
            </div>
          </div>
        </section>

        <!-- Actions -->
        <section class="card editor-card">
          <div class="card-head">
            <div>
              <h3 class="card-title">执行动作</h3>
              <p class="card-subtitle">每个分支 1–8 条动作，按顺序提交执行。</p>
            </div>
            <span class="step-number">03</span>
          </div>

          <div class="action-section">
            <div class="action-section-head">
              <span class="action-mark on"><CircleCheck :size="16" /> 触发时执行 <small>onTrue · 必填</small></span>
              <button type="button" class="add-action" :disabled="onTrueRows.length >= 8" @click="addRow('onTrue')">
                <Plus :size="14" /> 添加动作
              </button>
            </div>
            <div class="action-rows">
              <div v-for="(row, index) in onTrueRows" :key="index" class="action-row">
                <span class="action-index">{{ index + 1 }}</span>
                <select class="native-select action-select" :value="row.key" aria-label="动作类型" @change="onActionKeyChange(row, $event)">
                  <option v-if="!isActionAllowed(row.key)" :value="row.key">{{ actionLabel(row.key) }} · 当前设备不支持</option>
                  <option v-for="option in allowedActionOptions" :key="option.key" :value="option.key">{{ option.label }}</option>
                </select>
                <div class="action-value">
                  <template v-if="row.key === 'ambient_light.setBrightness'">
                    <input type="range" min="0" max="100" step="1" :value="Number(row.value)" aria-label="动作亮度" @input="onBrightnessInput(row, $event)" />
                    <input class="brightness-box" type="number" min="0" max="100" :value="Number(row.value)" aria-label="动作亮度数值" @input="onBrightnessInput(row, $event)" />
                    <span>%</span>
                  </template>
                  <template v-else-if="row.key === 'ambient_light.setColor'">
                    <input type="color" class="color-input" :value="String(row.value)" aria-label="动作灯光颜色" @input="onColorInput(row, $event)" />
                    <span class="mono color-text">{{ String(row.value).toUpperCase() }}</span>
                  </template>
                  <button v-else type="button" class="power-choice" :class="{ active: row.value === true }" @click="toggleActionPower(row)">
                    {{ row.value === true ? '开启' : '关闭' }}
                  </button>
                </div>
                <button type="button" class="row-remove" :disabled="onTrueRows.length <= 1" aria-label="删除此动作" @click="removeRow('onTrue', index)">
                  <Trash2 :size="15" />
                </button>
              </div>
            </div>
          </div>

          <div class="action-section false-section">
            <div class="action-section-head">
              <span class="action-mark off"><CircleX :size="16" /> 条件恢复时执行 <small>onFalse · 可选</small></span>
              <button type="button" class="add-action" :disabled="onFalseRows.length >= 8" @click="addRow('onFalse')">
                <Plus :size="14" /> 添加动作
              </button>
            </div>
            <div v-if="onFalseRows.length" class="action-rows">
              <div v-for="(row, index) in onFalseRows" :key="index" class="action-row">
                <span class="action-index">{{ index + 1 }}</span>
                <select class="native-select action-select" :value="row.key" aria-label="动作类型" @change="onActionKeyChange(row, $event)">
                  <option v-if="!isActionAllowed(row.key)" :value="row.key">{{ actionLabel(row.key) }} · 当前设备不支持</option>
                  <option v-for="option in allowedActionOptions" :key="option.key" :value="option.key">{{ option.label }}</option>
                </select>
                <div class="action-value">
                  <template v-if="row.key === 'ambient_light.setBrightness'">
                    <input type="range" min="0" max="100" step="1" :value="Number(row.value)" aria-label="动作亮度" @input="onBrightnessInput(row, $event)" />
                    <input class="brightness-box" type="number" min="0" max="100" :value="Number(row.value)" aria-label="动作亮度数值" @input="onBrightnessInput(row, $event)" />
                    <span>%</span>
                  </template>
                  <template v-else-if="row.key === 'ambient_light.setColor'">
                    <input type="color" class="color-input" :value="String(row.value)" aria-label="动作灯光颜色" @input="onColorInput(row, $event)" />
                    <span class="mono color-text">{{ String(row.value).toUpperCase() }}</span>
                  </template>
                  <button v-else type="button" class="power-choice" :class="{ active: row.value === true }" @click="toggleActionPower(row)">
                    {{ row.value === true ? '开启' : '关闭' }}
                  </button>
                </div>
                <button type="button" class="row-remove" aria-label="删除此动作" @click="removeRow('onFalse', index)"><Trash2 :size="15" /></button>
              </div>
            </div>
            <p v-else class="false-empty">留空表示条件恢复时不执行动作。</p>
          </div>
        </section>
      </div>

      <!-- Sidebar -->
      <aside class="editor-side">
        <section class="card preview-card">
          <p class="eyebrow"><Bot :size="13" /> RULE PREVIEW</p>
          <h3>{{ name.trim() || '未命名自动化规则' }}</h3>
          <p class="preview-desc">{{ description.trim() || '添加一段描述，说明这条规则要解决的问题。' }}</p>
          <div class="preview-line"><span class="tick">当</span><strong>{{ conditionPreview }}</strong></div>
          <div class="preview-line"><span class="tick">则</span>
            <div class="preview-actions">
              <span v-for="(row, index) in onTrueRows" :key="index">{{ actionLabel(row.key) }}</span>
            </div>
          </div>
          <div class="preview-chips">
            <span>{{ engineLabel(engine) }}</span>
            <span>{{ enabled ? '已启用' : '未启用' }}</span>
            <span>{{ priority === null ? '优先级 —' : `优先级 ${priority}` }}</span>
            <span v-if="cooldownMs && cooldownMs > 0"><Timer :size="11" /> 冷却 {{ cooldownMs }} ms</span>
          </div>
          <div v-if="currentView" class="capability-note">
            <Info :size="13" />
            <span>已读取设备能力：{{ currentView.capabilities.filter((c) => c.enabled).length }} 项可用。动作下拉框会按设备能力过滤。</span>
          </div>
        </section>

        <div v-if="errors.length" class="inline-note danger error-list" role="alert">
          <TriangleAlert :size="15" />
          <ul>
            <li v-for="item in errors" :key="item">{{ item }}</li>
          </ul>
        </div>

        <div class="save-bar card">
          <n-button attr-type="submit" type="primary" block :loading="submitting || automation.mutating" :disabled="initializing">
            <template #icon><Save :size="15" /></template>{{ isEdit ? '保存修改' : '创建规则' }}
          </n-button>
          <n-button block secondary :disabled="submitting || automation.mutating" @click="router.push({ name: 'automation' })">取消</n-button>
          <p class="save-note"><Info :size="12" /> 保存会通过 REST 提交并立即校验 schema 与设备能力。</p>
        </div>
      </aside>
    </form>
  </div>
</template>

<style scoped>
.editor-page { display: flex; flex-direction: column; gap: 14px; container-type: inline-size; }
.back-link {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  background: transparent;
  color: var(--muted);
  padding: 2px 0;
  font-size: 11.5px;
  cursor: pointer;
}
.back-link:hover { color: var(--brand-strong); }
.editor-hero { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
.editor-hero .eyebrow { margin: 0; color: var(--brand-strong); font-size: 10px; }
.editor-hero h2 { margin: 8px 0 6px; font-size: 26px; line-height: 1.25; letter-spacing: -0.03em; font-weight: 720; }
.editor-hero p:last-child { margin: 0; color: var(--muted); font-size: 12px; }
.version-chip { font-size: 10px; background: var(--surface-soft); border: 1px solid var(--line); border-radius: 99px; padding: 5px 10px; color: var(--muted); }
.editor-layout { display: grid; grid-template-columns: minmax(0, 1fr) 285px; align-items: start; gap: 18px; }
.editor-main { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.editor-card { padding: 22px 24px 24px; }
.step-number { font-size: 11px; font-weight: 700; color: var(--faint); letter-spacing: 0.08em; }
.field-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 18px; margin-top: 18px; }
.field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.span-2 { grid-column: span 2; }
.field-label { display: block; font-size: 11px; font-weight: 620; color: var(--text-soft); }
.field-label em { color: #c65858; font-style: normal; }
.field-label small { font-weight: 450; color: var(--muted); }
.field-hint { display: block; color: var(--muted); font-size: 10px; line-height: 1.6; }
.native-select,
.native-textarea {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface-soft);
  color: var(--text);
  padding: 0 10px;
  height: 34px;
  font-size: 11.5px;
  outline: none;
}
.native-textarea { height: auto; padding: 8px 10px; resize: vertical; line-height: 1.6; font-family: inherit; }
.native-select:focus, .native-textarea:focus { border-color: var(--brand); }
.native-select:disabled { opacity: 0.65; cursor: not-allowed; }
.inline-field { flex-direction: row; align-items: center; justify-content: space-between; border-top: 1px solid var(--line); padding-top: 13px; }
.condition-builder { margin-top: 17px; display: flex; flex-direction: column; gap: 14px; }
.metric-options { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 7px; }
.metric-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 1px solid var(--line);
  background: var(--surface-soft);
  color: var(--muted);
  border-radius: 99px;
  font-size: 11px;
  cursor: pointer;
}
.metric-chip.active { color: var(--metric); border-color: var(--metric); background: color-mix(in srgb, var(--metric) 10%, transparent); font-weight: 650; }
.metric-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--metric); }
.condition-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 13px; align-items: end; }
.unit-input { display: flex; align-items: center; gap: 7px; color: var(--muted); font-size: 11px; }
.condition-preview {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 12px 14px;
  border-radius: 11px;
  background: color-mix(in srgb, var(--brand) 8%, transparent);
  border: 1px dashed color-mix(in srgb, var(--brand) 32%, transparent);
}
.preview-label { display: inline-flex; align-items: center; gap: 3px; color: var(--brand-strong); font-size: 10px; font-weight: 650; }
.condition-preview strong { font-size: 12.5px; }
.preview-note { flex-basis: 100%; font-size: 10px; color: var(--muted); }
.action-section { margin-top: 16px; }
.action-section + .action-section { border-top: 1px solid var(--line); padding-top: 14px; }
.action-section-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 8px; }
.action-mark { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 620; }
.action-mark.on { color: #198a6d; }
.action-mark.off { color: #9a752b; }
.action-mark small { color: var(--faint); font-weight: 450; margin-left: 4px; }
.add-action { display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); color: var(--brand-strong); padding: 4px 8px; font-size: 10.5px; cursor: pointer; }
.add-action:disabled { opacity: 0.45; cursor: not-allowed; }
.action-rows { display: flex; flex-direction: column; gap: 7px; }
.action-row { display: grid; grid-template-columns: 19px minmax(150px, 1fr) minmax(150px, 1fr) 26px; gap: 7px; align-items: center; background: var(--surface-soft); border: 1px solid var(--line); border-radius: 10px; padding: 6px 8px; }
.action-index { display: grid; place-items: center; width: 18px; height: 18px; background: var(--surface); border-radius: 50%; font-size: 9px; color: var(--muted); }
.action-select { height: 28px; font-size: 10.5px; background: var(--surface); }
.action-value { display: flex; align-items: center; gap: 7px; min-width: 0; font-size: 10px; color: var(--muted); }
.action-value input[type='range'] { flex: 1; min-width: 40px; accent-color: var(--brand); }
.brightness-box { width: 52px; height: 27px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); color: var(--text); padding: 0 4px; text-align: center; font-size: 10.5px; }
.color-input { width: 46px; height: 27px; border: 0; background: transparent; padding: 0; cursor: pointer; }
.color-text { font-size: 10px; color: var(--text-soft); }
.power-choice { border: 1px solid var(--line); border-radius: 7px; background: var(--surface); color: var(--muted); padding: 4px 10px; font-size: 10.5px; cursor: pointer; min-width: 54px; }
.power-choice.active { border-color: #57b79d; color: #198a6d; background: rgba(52, 184, 148, 0.1); font-weight: 650; }
.row-remove { border: 0; background: transparent; color: var(--faint); padding: 4px; border-radius: 6px; cursor: pointer; display: grid; place-items: center; }
.row-remove:hover:not(:disabled) { color: #c65858; background: rgba(229, 107, 107, 0.1); }
.row-remove:disabled { opacity: 0.25; cursor: not-allowed; }
.false-empty { margin: 0; padding: 12px; font-size: 10.5px; color: var(--faint); border: 1px dashed var(--line); border-radius: 10px; }
.editor-side { display: flex; flex-direction: column; gap: 13px; position: sticky; top: 0; }
.preview-card { padding: 20px; }
.preview-card .eyebrow { display: inline-flex; align-items: center; gap: 5px; margin: 0; color: var(--brand-strong); font-size: 9.5px; }
.preview-card h3 { margin: 11px 0 5px; font-size: 17px; line-height: 1.4; font-weight: 680; }
.preview-desc { margin: 0 0 14px; color: var(--muted); font-size: 10.5px; line-height: 1.65; }
.preview-line { display: flex; gap: 9px; align-items: flex-start; padding: 8px 0; border-top: 1px solid var(--line); font-size: 11px; }
.tick { flex: 0 0 auto; color: var(--faint); font-size: 10px; padding-top: 2px; }
.preview-actions { display: flex; flex-wrap: wrap; gap: 4px; }
.preview-actions span { background: var(--surface-soft); border-radius: 6px; padding: 2px 6px; font-size: 10px; color: var(--text-soft); }
.preview-chips { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 11px; }
.preview-chips span { display: inline-flex; align-items: center; gap: 3px; font-size: 9.5px; color: var(--muted); background: var(--surface-soft); border-radius: 99px; padding: 3px 7px; }
.capability-note { display: flex; gap: 6px; margin-top: 14px; font-size: 10px; line-height: 1.6; color: var(--muted); }
.error-list { display: flex; align-items: flex-start; gap: 7px; font-size: 10.5px; }
.error-list ul { margin: 0; padding-left: 15px; }
.error-list li { margin: 2px 0; }
.save-bar { padding: 14px; display: flex; flex-direction: column; gap: 8px; }
.save-note { display: flex; gap: 5px; margin: 2px 0 0; color: var(--faint); font-size: 9.5px; line-height: 1.55; }
.empty-panel { padding: 60px 24px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 10px; color: var(--muted); }
.empty-panel h3 { margin: 0; color: var(--text); }
.empty-panel p { margin: 0; font-size: 11.5px; }
.empty-icon { display: grid; place-items: center; width: 62px; height: 62px; border-radius: 20px; color: var(--brand-strong); background: var(--surface-soft); }
@container (max-width: 920px) {
  .editor-layout { grid-template-columns: minmax(0, 1fr); }
  .editor-side { position: static; }
  .condition-grid { grid-template-columns: 1fr 1fr; }
}
@container (max-width: 620px) {
  .field-grid { grid-template-columns: 1fr; }
  .span-2 { grid-column: span 1; }
  .condition-grid { grid-template-columns: 1fr; }
  .action-row { grid-template-columns: 19px minmax(0, 1fr) 26px; }
  .action-value { grid-column: 2; }
}
</style>
