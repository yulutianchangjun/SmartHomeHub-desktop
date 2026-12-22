import type { CommandDto, MetricKey } from '@/types/contracts'

export type Tone = 'success' | 'warning' | 'error' | 'info' | 'neutral'

export interface MetricMeta {
  key: MetricKey
  label: string
  unit: string
  color: string
}

const METRIC_META: Record<MetricKey, MetricMeta> = {
  temperature: { key: 'temperature', label: '温度', unit: '°C', color: '#e4763d' },
  humidity: { key: 'humidity', label: '湿度', unit: '%RH', color: '#2c86d8' },
  pressure: { key: 'pressure', label: '气压', unit: 'hPa', color: '#7c62d8' },
  illuminance: { key: 'illuminance', label: '光照', unit: 'lx', color: '#d69416' },
  presence: { key: 'presence', label: '人体存在', unit: '', color: '#0f9f8a' },
}

export const METRIC_ORDER: MetricKey[] = [
  'temperature',
  'humidity',
  'illuminance',
  'pressure',
  'presence',
]

export function metricMeta(metric: string): MetricMeta {
  return METRIC_META[metric as MetricKey] ?? { key: metric as MetricKey, label: metric, unit: '', color: '#64748b' }
}

export function metricLabel(metric: string): string {
  return metricMeta(metric).label
}

export function metricUnit(metric: string): string {
  return metricMeta(metric).unit
}

export function metricColor(metric: string): string {
  return metricMeta(metric).color
}

/** Human-readable numeric reading without the unit suffix. */
export function formatMetricValue(metric: string, value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (metric === 'presence') {
    if (value === true) return '有人'
    if (value === false) return '无人'
    return '—'
  }
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return String(value)
  if (metric === 'temperature' || metric === 'humidity' || metric === 'pressure') {
    return number.toFixed(metric === 'pressure' ? 1 : 1)
  }
  if (metric === 'illuminance') {
    return Number.isInteger(number) ? String(number) : number.toFixed(1)
  }
  return String(number)
}

export function displayMetricUnit(metric: string, reported?: string | null): string {
  const trimmed = reported?.trim()
  if (trimmed) return trimmed
  return metricUnit(metric)
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function formatDateTime(value: string | null | undefined, seconds = true): string {
  if (!value) return '—'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}${seconds ? `:${pad(date.getSeconds())}` : ''}`
  )
}

export function formatShortDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function formatClock(value: string | number | null | undefined, seconds = false): string {
  if (value === null || value === undefined) return '—'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  return `${pad(date.getHours())}:${pad(date.getMinutes())}${seconds ? `:${pad(date.getSeconds())}` : ''}`
}

export function formatRelative(value: string | number | null | undefined, nowMs = Date.now()): string {
  if (value === null || value === undefined) return '暂无记录'
  const time = typeof value === 'number' ? value : Date.parse(value)
  if (!Number.isFinite(time)) return '—'
  const seconds = Math.floor((nowMs - time) / 1000)
  if (seconds < 10) return '刚刚'
  if (seconds < 60) return `${seconds} 秒前`
  if (seconds < 3600) return `${Math.floor(seconds / 60)} 分钟前`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} 小时前`
  if (seconds < 86400 * 30) return `${Math.floor(seconds / 86400)} 天前`
  return formatShortDateTime(new Date(time).toISOString())
}

export function formatDurationFromMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—'
  if (ms < 1000) return `${ms} ms`
  const seconds = ms / 1000
  if (seconds < 60) return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)} 秒`
  const minutes = ms / 60000
  if (minutes < 60) return `${Number.isInteger(minutes) ? minutes : minutes.toFixed(1)} 分钟`
  const hours = ms / 3600000
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} 小时`
}

export function formatNumber(value: number): string {
  return value.toLocaleString('zh-CN')
}

export function availabilityLabel(value: string): string {
  if (value === 'ONLINE') return '在线'
  if (value === 'OFFLINE') return '离线'
  return '未知'
}

export function availabilityTone(value: string): Tone {
  if (value === 'ONLINE') return 'success'
  if (value === 'OFFLINE') return 'error'
  return 'neutral'
}

export function commandStatusLabel(status: string): string {
  switch (status) {
    case 'CREATED':
      return '已创建'
    case 'PUBLISHED':
      return '已发布'
    case 'RECEIVED':
      return '设备已接收'
    case 'EXECUTING':
      return '执行中'
    case 'SUCCEEDED':
      return '执行成功'
    case 'FAILED':
      return '执行失败'
    case 'TIMEOUT':
      return '执行超时'
    default:
      return status || '未知'
  }
}

export function commandStatusTone(status: string): Tone {
  if (status === 'SUCCEEDED') return 'success'
  if (status === 'FAILED' || status === 'TIMEOUT') return 'error'
  if (status === 'EXECUTING' || status === 'RECEIVED') return 'info'
  if (status === 'PUBLISHED') return 'warning'
  return 'neutral'
}

export function commandStatusDetail(status: string, errorCode: string | null, errorMessage: string | null): string {
  if (status === 'FAILED' || status === 'TIMEOUT') {
    return errorMessage || errorCode || '命令未完成'
  }
  switch (status) {
    case 'CREATED':
      return '命令已提交，等待发布'
    case 'PUBLISHED':
      return '已发往设备，等待确认'
    case 'RECEIVED':
      return '设备已收到，等待执行'
    case 'EXECUTING':
      return '设备正在执行'
    case 'SUCCEEDED':
      return '设备已执行成功'
    default:
      return '等待设备回报'
  }
}

export function engineLabel(engine: string): string {
  return engine === 'DEVICE' ? '设备本地' : engine === 'BACKEND' ? '后端规则' : engine
}

export function edgeLabel(edge: string): string {
  if (edge === 'activated') return '条件成立'
  if (edge === 'deactivated') return '条件不成立'
  return edge
}

export function eventTypeLabel(type: string): string {
  switch (type) {
    case 'device_boot':
      return '设备启动'
    case 'config_applied':
      return '配置已应用'
    case 'automation_applied':
      return '自动化已应用'
    case 'automation_executed':
      return '自动化已执行'
    case 'telemetry_invalid':
      return '遥测数据无效'
    default:
      return type
  }
}

export function severityLabel(severity: string): string {
  switch (severity.toUpperCase()) {
    case 'INFO':
      return '信息'
    case 'WARNING':
    case 'WARN':
      return '警告'
    case 'ERROR':
      return '错误'
    case 'CRITICAL':
      return '严重'
    default:
      return severity
  }
}

export function severityTone(severity: string): Tone {
  switch (severity.toUpperCase()) {
    case 'ERROR':
    case 'CRITICAL':
      return 'error'
    case 'WARNING':
    case 'WARN':
      return 'warning'
    default:
      return 'info'
  }
}

function objectValue(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

export function describeCommand(command: Pick<CommandDto, 'component' | 'action' | 'params'>): string {
  const key = `${command.component}.${command.action}`
  const value = command.params?.value
  switch (key) {
    case 'fan.setPower':
      return value === true ? '打开风扇' : '关闭风扇'
    case 'ambient_light.setPower':
      return value === true ? '开灯' : '关灯'
    case 'ambient_light.setBrightness':
      return `亮度 ${String(value)}%`
    case 'ambient_light.setColor': {
      const colour = objectValue(value)
      return colour
        ? `颜色 (${String(colour.r)}, ${String(colour.g)}, ${String(colour.b)})`
        : '设置灯光颜色'
    }
    case 'buzzer.setPower':
      return value === true ? '打开蜂鸣器' : '关闭蜂鸣器'
    case 'display.setPower':
      return value === true ? '点亮显示屏' : '关闭显示屏'
    case 'device.setMode':
      return value === 'manual' ? '切换手动模式' : '切换自动模式'
    default:
      return key
  }
}

export function auditActionLabel(action: string): string {
  const labels: Record<string, string> = {
    LOGIN_SUCCESS: '登录成功',
    LOGIN_FAILURE: '登录失败',
    CREATE_COMMAND: '创建命令',
    UPDATE_CONFIG: '更新配置',
    CREATE_RULE: '创建规则',
    UPDATE_RULE: '更新规则',
    DELETE_RULE: '删除规则',
    CREATE_USER: '创建用户',
    UPDATE_USER: '修改用户',
  }
  return labels[action] ?? action
}

export function resourceTypeLabel(resourceType: string): string {
  const labels: Record<string, string> = {
    AUTH: '认证',
    COMMAND: '命令',
    DEVICE_CONFIG: '设备配置',
    AUTOMATION_RULE: '自动化规则',
    RULE: '自动化规则',
    USER: '用户',
  }
  return labels[resourceType] ?? resourceType
}
