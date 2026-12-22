import {
  parseAutomationLog,
  parseCommand,
  parseConfig,
  parseDeviceBinding,
  parseDeviceSummary,
  parseDeviceView,
  parseHistory,
  parseLoginResult,
  parsePage,
  parseRule,
  parseUser,
  parseLatest,
  parseEvent,
  parseOperationLog,
  parseUnbindResult,
  type AppUser,
  type AutomationLog,
  type AutomationRule,
  type CommandDto,
  type ConfigDto,
  type DeviceBinding,
  type DeviceEvent,
  type DeviceSummary,
  type DeviceView,
  type LoginResult,
  type OperationLog,
  type PageResult,
  type TelemetryHistory,
  type TelemetryLatest,
  type UnbindResult,
} from '@/types/contracts'
import { ApiClient } from './http'
import { getApiContext } from './runtime'
import { apiBaseFor } from './serverUrl'

const client = new ApiClient({
  baseUrl: () => apiBaseFor(getApiContext().serverUrl),
  token: () => getApiContext().token,
})

const seg = (value: string) => encodeURIComponent(value)
type Query = Record<string, string | number | boolean | null | undefined>

export interface CommandListQuery {
  deviceId?: string
  status?: string
  page?: number
  size?: number
}

export interface RuleListQuery {
  deviceId?: string
  engine?: string
  enabled?: boolean | null
  page?: number
  size?: number
}

export interface AutomationLogQuery {
  deviceId?: string
  ruleId?: string
  engine?: string
  success?: boolean | null
  page?: number
  size?: number
}

export interface OperationLogQuery {
  action?: string
  resourceType?: string
  result?: string
  userId?: string
  from?: string
  to?: string
  page?: number
  size?: number
}

export interface DeviceConfigPatch {
  expectedVersion: number
  telemetryIntervalMs?: number
  heartbeatIntervalMs?: number
}

export const api = {
  login(username: string, password: string): Promise<LoginResult> {
    return client.request<unknown>('POST', '/auth/login', { body: { username, password } }).then(parseLoginResult)
  },
  me(): Promise<AppUser> {
    return client.get<unknown>('/auth/me').then(parseUser)
  },
  getDevices(): Promise<DeviceSummary[]> {
    return client.get<unknown>('/devices').then((data) => {
      if (!Array.isArray(data)) return []
      return data.map(parseDeviceSummary)
    })
  },
  bindDevice(sn: string): Promise<DeviceBinding> {
    return client.post<unknown>('/devices/bind', { sn }).then(parseDeviceBinding)
  },
  unbindDevice(deviceId: string): Promise<UnbindResult> {
    return client.delete<unknown>(`/devices/${seg(deviceId)}/binding`).then(parseUnbindResult)
  },
  getDevice(deviceId: string): Promise<DeviceView> {
    return client.get<unknown>(`/devices/${seg(deviceId)}`).then(parseDeviceView)
  },
  getLatestTelemetry(deviceId: string): Promise<TelemetryLatest[]> {
    return client.get<unknown>(`/devices/${seg(deviceId)}/telemetry/latest`).then((data) => {
      if (!Array.isArray(data)) return []
      return data.map(parseLatest)
    })
  },
  getHistory(params: {
    deviceId: string
    metric: string
    interval: string
    from: string
    to: string
  }): Promise<TelemetryHistory> {
    return client
      .get<unknown>(`/devices/${seg(params.deviceId)}/telemetry/history`, {
        metric: params.metric,
        interval: params.interval,
        from: params.from,
        to: params.to,
      })
      .then(parseHistory)
  },
  getEvents(
    deviceId: string,
    params: { page?: number; size?: number } = {},
  ): Promise<PageResult<DeviceEvent>> {
    return client
      .get<unknown>(`/devices/${seg(deviceId)}/events`, {
        page: params.page ?? 1,
        size: params.size ?? 30,
      })
      .then((data) => parsePage(data, parseEvent))
  },
  createCommand(
    deviceId: string,
    input: { component: string; action: string; params: Record<string, unknown>; timeoutMs?: number },
  ): Promise<CommandDto> {
    const body: Record<string, unknown> = {
      component: input.component,
      action: input.action,
      params: input.params,
      source: 'DESKTOP',
    }
    if (input.timeoutMs !== undefined) body.timeoutMs = input.timeoutMs
    return client
      .post<unknown>(`/devices/${seg(deviceId)}/commands`, body)
      .then(parseCommand)
  },
  getCommand(commandId: string): Promise<CommandDto> {
    return client.get<unknown>(`/commands/${seg(commandId)}`).then(parseCommand)
  },
  getCommands(query: CommandListQuery = {}): Promise<PageResult<CommandDto>> {
    return client
      .get<unknown>('/commands', { ...query } as Query)
      .then((data) => parsePage(data, parseCommand))
  },
  updateConfig(deviceId: string, patch: DeviceConfigPatch): Promise<ConfigDto> {
    return client.put<unknown>(`/devices/${seg(deviceId)}/config`, patch).then(parseConfig)
  },

  getRules(query: RuleListQuery = {}): Promise<PageResult<AutomationRule>> {
    return client
      .get<unknown>('/automation/rules', { page: 1, size: 100, ...query } as Query)
      .then((data) => parsePage(data, parseRule))
  },
  createRule(body: Record<string, unknown>): Promise<AutomationRule> {
    return client.post<unknown>('/automation/rules', body).then(parseRule)
  },
  updateRule(ruleId: string, body: Record<string, unknown>): Promise<AutomationRule> {
    return client.put<unknown>(`/automation/rules/${seg(ruleId)}`, body).then(parseRule)
  },
  setRuleEnabled(ruleId: string, enabled: boolean, version: number): Promise<AutomationRule> {
    return client
      .patch<unknown>(`/automation/rules/${seg(ruleId)}/enabled`, { enabled, version })
      .then(parseRule)
  },
  deleteRule(ruleId: string, version: number): Promise<void> {
    return client.delete<unknown>(`/automation/rules/${seg(ruleId)}`, { version }).then(() => undefined)
  },
  getAutomationLogs(query: AutomationLogQuery = {}): Promise<PageResult<AutomationLog>> {
    return client
      .get<unknown>('/automation/logs', { page: 1, size: 50, ...query } as Query)
      .then((data) => parsePage(data, parseAutomationLog))
  },
  getOperationLogs(query: OperationLogQuery = {}): Promise<PageResult<OperationLog>> {
    return client
      .get<unknown>('/operation-logs', { page: 1, size: 50, ...query } as Query)
      .then((data) => parsePage(data, parseOperationLog))
  },
}

export type SmartApi = typeof api
