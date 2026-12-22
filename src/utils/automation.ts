import type { AutomationAction, JsonObject, RuleCondition } from '@/types/contracts'
import { formatMetricValue, metricLabel, metricUnit } from './format'

export type ActionKey =
  | 'fan.setPower'
  | 'ambient_light.setPower'
  | 'ambient_light.setBrightness'
  | 'ambient_light.setColor'
  | 'buzzer.setPower'
  | 'display.setPower'

export interface ActionOption {
  key: ActionKey
  label: string
  shortLabel: string
}

export const ACTION_OPTIONS: ActionOption[] = [
  { key: 'fan.setPower', label: '风扇开关', shortLabel: '风扇' },
  { key: 'ambient_light.setPower', label: '氛围灯开关', shortLabel: '灯光电源' },
  { key: 'ambient_light.setBrightness', label: '灯光亮度', shortLabel: '亮度' },
  { key: 'ambient_light.setColor', label: '灯光颜色', shortLabel: '颜色' },
  { key: 'buzzer.setPower', label: '蜂鸣器开关', shortLabel: '蜂鸣器' },
  { key: 'display.setPower', label: 'OLED 屏幕开关', shortLabel: '屏幕' },
]

export type ActionValue = boolean | number | string

export interface ActionRow {
  key: ActionKey
  value: ActionValue
}

export function isActionKey(value: string): value is ActionKey {
  return ACTION_OPTIONS.some((option) => option.key === value)
}

export function actionKeyOf(action: Pick<AutomationAction, 'component' | 'action'>): string {
  return `${action.component}.${action.action}`
}

export function defaultActionValue(key: ActionKey): ActionValue {
  if (key === 'ambient_light.setBrightness') return 60
  if (key === 'ambient_light.setColor') return '#ffd166'
  return true
}

export function newActionRow(key: ActionKey): ActionRow {
  return { key, value: defaultActionValue(key) }
}

export function rgbToHex(r: number, g: number, b: number): string {
  const byte = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
  return `#${byte(r)}${byte(g)}${byte(b)}`
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!match) return null
  const number = Number.parseInt(match[1], 16)
  return { r: (number >> 16) & 255, g: (number >> 8) & 255, b: number & 255 }
}

/** Convert the API action shape into the flat, editable row model. */
export function actionToRow(action: AutomationAction): ActionRow | null {
  const key = actionKeyOf(action)
  if (!isActionKey(key)) return null
  const value = action.params.value
  if (key === 'ambient_light.setBrightness') {
    const brightness = Number(value)
    return { key, value: Number.isFinite(brightness) ? brightness : 60 }
  }
  if (key === 'ambient_light.setColor') {
    if (value !== null && typeof value === 'object') {
      const colour = value as Record<string, unknown>
      return { key, value: rgbToHex(Number(colour.r ?? 255), Number(colour.g ?? 209), Number(colour.b ?? 102)) }
    }
    return { key, value: '#ffd166' }
  }
  return { key, value: Boolean(value) }
}

export function rowToAction(row: ActionRow): AutomationAction | null {
  const [component, action] = row.key.split('.')
  let params: JsonObject
  if (row.key === 'ambient_light.setBrightness') {
    const brightness = Number(row.value)
    if (!Number.isFinite(brightness)) return null
    params = { value: Math.round(brightness) }
  } else if (row.key === 'ambient_light.setColor') {
    const rgb = hexToRgb(String(row.value))
    if (!rgb) return null
    params = { value: rgb }
  } else {
    params = { value: Boolean(row.value) }
  }
  return { component, action, params }
}

export function describeAutomationAction(action: AutomationAction): string {
  const key = actionKeyOf(action)
  const value = action.params.value
  switch (key) {
    case 'fan.setPower':
      return value === true ? '打开风扇' : '关闭风扇'
    case 'ambient_light.setPower':
      return value === true ? '开灯' : '关灯'
    case 'ambient_light.setBrightness':
      return `亮度 ${String(value)}%`
    case 'ambient_light.setColor': {
      if (value !== null && typeof value === 'object') {
        const colour = value as Record<string, unknown>
        return `灯光颜色 #${rgbToHex(Number(colour.r), Number(colour.g), Number(colour.b)).slice(1).toUpperCase()}`
      }
      return '设置灯光颜色'
    }
    case 'buzzer.setPower':
      return value === true ? '打开蜂鸣器' : '关闭蜂鸣器'
    case 'display.setPower':
      return value === true ? '点亮显示屏' : '关闭显示屏'
    default:
      return key
  }
}

export function operatorSymbol(operator: string): string {
  switch (operator) {
    case 'gt':
      return '>'
    case 'gte':
      return '≥'
    case 'lt':
      return '<'
    case 'lte':
      return '≤'
    case 'eq':
      return '='
    case 'ne':
      return '≠'
    default:
      return operator
  }
}

export function operatorOptions(metric: string): { label: string; value: string }[] {
  if (metric === 'presence') {
    return [
      { label: '等于（=）', value: 'eq' },
      { label: '不等于（≠）', value: 'ne' },
    ]
  }
  return [
    { label: '大于（>）', value: 'gt' },
    { label: '大于等于（≥）', value: 'gte' },
    { label: '小于（<）', value: 'lt' },
    { label: '小于等于（≤）', value: 'lte' },
    { label: '等于（=）', value: 'eq' },
    { label: '不等于（≠）', value: 'ne' },
  ]
}

export function describeRuleCondition(trigger: JsonObject, condition: RuleCondition): string {
  const metric = String(trigger.metric ?? '')
  const symbol = operatorSymbol(condition.operator)
  if (metric === 'presence') {
    return `${metricLabel(metric)} ${symbol} ${condition.value === true ? '有人' : '无人'}`
  }
  const unit = metricUnit(metric)
  const value = formatMetricValue(metric, condition.value)
  const suffix = unit ? ` ${unit}` : ''
  const hysteresis =
    condition.hysteresis !== null && condition.hysteresis !== undefined && condition.hysteresis > 0
      ? ` · 回差 ${condition.hysteresis}${suffix}`
      : ''
  return `${metricLabel(metric)} ${symbol} ${value}${suffix}${hysteresis}`
}
