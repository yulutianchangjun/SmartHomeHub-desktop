// DTOs and defensive parsers for the public SmartHomeHub contract.
// The backend remains the source of truth; absent optional values stay null
// instead of being replaced with invented hardware state.

export type JsonObject = Record<string, unknown>
export type HistoryInterval = 'raw' | '1m' | '1h'
export type MetricKey = 'temperature' | 'humidity' | 'pressure' | 'illuminance' | 'presence'

export function obj(value: unknown): JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : {}
}

export function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

export function str(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return fallback
  return String(value)
}

export function strOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const text = String(value)
  return text.length ? text : null
}

export function num(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

export function numOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

export function bool(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback
}

export function iso(value: unknown): string | null {
  if (typeof value === 'string' && value.length) return value
  if (typeof value === 'number' && Number.isFinite(value)) return new Date(value).toISOString()
  return null
}

export function isoRequired(value: unknown): string {
  return iso(value) ?? new Date(0).toISOString()
}

export interface AppUser {
  id: string
  username: string
  displayName: string
  role: string
  enabled: boolean
  lastLoginAt: string | null
  createdAt: string | null
  updatedAt: string | null
}

export function parseUser(value: unknown): AppUser {
  const j = obj(value)
  return {
    id: str(j.id),
    username: str(j.username),
    displayName: str(j.displayName),
    role: str(j.role, 'USER'),
    enabled: bool(j.enabled, true),
    lastLoginAt: iso(j.lastLoginAt),
    createdAt: iso(j.createdAt),
    updatedAt: iso(j.updatedAt),
  }
}

export interface LoginResult {
  accessToken: string
  tokenType: string
  expiresAt: string
  user: AppUser
}

export function parseLoginResult(value: unknown): LoginResult {
  const j = obj(value)
  return {
    accessToken: str(j.accessToken),
    tokenType: str(j.tokenType, 'Bearer'),
    expiresAt: isoRequired(j.expiresAt),
    user: parseUser(j.user),
  }
}

export interface DeviceSummary {
  deviceId: string
  /** SN printed on the device label; used to claim (bind) the device. */
  sn: string
  name: string
  model: string
  firmwareVersion: string | null
  availability: string
  online: boolean
  lastSeenAt: string | null
  availabilityChangedAt: string | null
  configVersion: number
  appliedVersion: number | null
  automationVersion: number
  automationAppliedVersion: number | null
  stateReportedAt: string | null
  updatedAt: string | null
}

export function parseDeviceSummary(value: unknown): DeviceSummary {
  const j = obj(value)
  return {
    deviceId: str(j.deviceId),
    sn: str(j.sn, ''),
    name: str(j.name, '未命名设备'),
    model: str(j.model),
    firmwareVersion: strOrNull(j.firmwareVersion),
    availability: str(j.availability, 'UNKNOWN'),
    online: bool(j.online),
    lastSeenAt: iso(j.lastSeenAt),
    availabilityChangedAt: iso(j.availabilityChangedAt),
    configVersion: num(j.configVersion),
    appliedVersion: numOrNull(j.appliedVersion),
    automationVersion: num(j.automationVersion),
    automationAppliedVersion: numOrNull(j.automationAppliedVersion),
    stateReportedAt: iso(j.stateReportedAt),
    updatedAt: iso(j.updatedAt),
  }
}

export interface DeviceBinding {
  deviceId: string
  sn: string
  boundAt: string | null
}

export function parseDeviceBinding(value: unknown): DeviceBinding {
  const j = obj(value)
  return {
    deviceId: str(j.deviceId),
    sn: str(j.sn),
    boundAt: iso(j.boundAt),
  }
}

export interface UnbindResult {
  deviceId: string
  unbound: boolean
  removed: boolean
}

export function parseUnbindResult(value: unknown): UnbindResult {
  const j = obj(value)
  return {
    deviceId: str(j.deviceId),
    unbound: bool(j.unbound),
    removed: bool(j.removed),
  }
}

export interface CapabilityInfo {
  component: string
  action: string
  enabled: boolean
  description: string
  paramsSchema: JsonObject
}

export function capabilityKey(c: Pick<CapabilityInfo, 'component' | 'action'>): string {
  return `${c.component}.${c.action}`
}

export function parseCapability(value: unknown): CapabilityInfo {
  const j = obj(value)
  return {
    component: str(j.component),
    action: str(j.action),
    enabled: bool(j.enabled),
    description: str(j.description),
    paramsSchema: obj(j.paramsSchema),
  }
}

export interface ConfigDto {
  deviceId: string
  configVersion: number
  appliedVersion: number | null
  telemetryIntervalMs: number
  heartbeatIntervalMs: number
  updatedAt: string | null
}

export function parseConfig(value: unknown): ConfigDto {
  const j = obj(value)
  return {
    deviceId: str(j.deviceId),
    configVersion: num(j.configVersion),
    appliedVersion: numOrNull(j.appliedVersion),
    telemetryIntervalMs: num(j.telemetryIntervalMs),
    heartbeatIntervalMs: num(j.heartbeatIntervalMs),
    updatedAt: iso(j.updatedAt),
  }
}

/** The UI-facing state is normalised from the nested MQTT state payload. */
export interface DeviceState {
  fanPower: boolean
  lightPower: boolean
  lightBrightness: number
  lightR: number
  lightG: number
  lightB: number
  buzzerPower: boolean
  displayPower: boolean
  mode: 'automatic' | 'manual'
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value))
}

export function parseDeviceState(value: unknown): DeviceState {
  const j = obj(value)
  const fan = obj(j.fan)
  const light = obj(j.ambient_light)
  const color = obj(light.color)
  const buzzer = obj(j.buzzer)
  const display = obj(j.display)
  return {
    fanPower: bool(fan.power),
    lightPower: bool(light.power),
    lightBrightness: clamp(num(light.brightness), 0, 100),
    lightR: clamp(num(color.r), 0, 255),
    lightG: clamp(num(color.g), 0, 255),
    lightB: clamp(num(color.b), 0, 255),
    buzzerPower: bool(buzzer.power),
    displayPower: bool(display.power),
    mode: str(j.mode, 'automatic') === 'manual' ? 'manual' : 'automatic',
  }
}

export interface DeviceView {
  summary: DeviceSummary
  state: DeviceState | null
  stateReceivedAt: string | null
  stateLastMessageId: string | null
  config: ConfigDto
  capabilities: CapabilityInfo[]
}

export function hasCapability(view: DeviceView | undefined | null, component: string, action: string): boolean {
  return Boolean(view?.capabilities.some((c) => c.component === component && c.action === action && c.enabled))
}

export function parseDeviceView(value: unknown): DeviceView {
  const j = obj(value)
  return {
    summary: parseDeviceSummary(j),
    state: j.state === null || j.state === undefined ? null : parseDeviceState(j.state),
    stateReceivedAt: iso(j.stateReceivedAt),
    stateLastMessageId: strOrNull(j.stateLastMessageId),
    config: parseConfig(j.config),
    capabilities: arr(j.capabilities).map((item) => parseCapability(item)),
  }
}

export interface TelemetryLatest {
  deviceId: string
  metric: string
  value: unknown
  unit: string
  recordedAt: string
  receivedAt: string
}

export function parseLatest(value: unknown): TelemetryLatest {
  const j = obj(value)
  return {
    deviceId: str(j.deviceId),
    metric: str(j.metric),
    value: j.value,
    unit: str(j.unit),
    recordedAt: isoRequired(j.recordedAt),
    receivedAt: isoRequired(j.receivedAt),
  }
}

export interface TelemetryHistoryPoint {
  time: string
  value: unknown
  avg: number | null
  min: number | null
  max: number | null
  count: number | null
  trueCount: number | null
  totalCount: number | null
  trueRatio: number | null
}

export function parseHistoryPoint(value: unknown): TelemetryHistoryPoint {
  const j = obj(value)
  return {
    time: isoRequired(j.bucketStart ?? j.recordedAt),
    value: j.value,
    avg: numOrNull(j.avg),
    min: numOrNull(j.min),
    max: numOrNull(j.max),
    count: numOrNull(j.count),
    trueCount: numOrNull(j.trueCount),
    totalCount: numOrNull(j.totalCount),
    trueRatio: numOrNull(j.trueRatio),
  }
}

export interface TelemetryHistory {
  deviceId: string
  metric: string
  unit: string
  interval: string
  from: string
  to: string
  points: TelemetryHistoryPoint[]
}

export function parseHistory(value: unknown): TelemetryHistory {
  const j = obj(value)
  return {
    deviceId: str(j.deviceId),
    metric: str(j.metric),
    unit: str(j.unit),
    interval: str(j.interval),
    from: isoRequired(j.from),
    to: isoRequired(j.to),
    points: arr(j.points).map((item) => parseHistoryPoint(item)),
  }
}

/** Value normalised for plotting only. Presence ratios become 0..100 %. */
export function chartValue(point: TelemetryHistoryPoint): number | null {
  if (point.trueRatio !== null) return point.trueRatio * 100
  if (point.avg !== null) return point.avg
  if (typeof point.value === 'boolean') return point.value ? 1 : 0
  if (typeof point.value === 'number' && Number.isFinite(point.value)) return point.value
  return null
}

export function isAggregatePoint(point: TelemetryHistoryPoint): boolean {
  return point.avg !== null || point.trueRatio !== null
}

export interface DeviceEvent {
  eventId: string
  deviceId: string
  messageId: string
  eventType: string
  severity: string
  occurredAt: string
  receivedAt: string
  data: unknown
}

export function parseEvent(value: unknown): DeviceEvent {
  const j = obj(value)
  return {
    eventId: str(j.eventId),
    deviceId: str(j.deviceId),
    messageId: str(j.messageId),
    eventType: str(j.eventType),
    severity: str(j.severity, 'INFO'),
    occurredAt: isoRequired(j.occurredAt),
    receivedAt: isoRequired(j.receivedAt),
    data: j.data,
  }
}

export interface Requester {
  id: string
  username: string
}

export interface CommandResult {
  success: boolean
  state: unknown
  errorCode: string | null
  errorMessage: string | null
  reportedAt: string | null
  receivedAt: string | null
  late: boolean
}

export interface CommandDto {
  commandId: string
  deviceId: string
  component: string
  action: string
  params: JsonObject
  status: string
  source: string
  requestedBy: Requester | null
  automationRuleId: string | null
  timeoutMs: number
  expiresAt: string
  createdAt: string
  publishedAt: string | null
  ackedAt: string | null
  executingAt: string | null
  finishedAt: string | null
  errorCode: string | null
  errorMessage: string | null
  result: CommandResult | null
}

export function commandKey(command: Pick<CommandDto, 'component' | 'action'>): string {
  return `${command.component}.${command.action}`
}

export function isTerminalCommand(status: string): boolean {
  return status === 'SUCCEEDED' || status === 'FAILED' || status === 'TIMEOUT'
}

export function parseCommand(value: unknown): CommandDto {
  const j = obj(value)
  const requester = j.requestedBy === null || j.requestedBy === undefined ? null : obj(j.requestedBy)
  const result = j.result === null || j.result === undefined ? null : obj(j.result)
  return {
    commandId: str(j.commandId),
    deviceId: str(j.deviceId),
    component: str(j.component),
    action: str(j.action),
    params: obj(j.params),
    status: str(j.status, 'CREATED'),
    source: str(j.source, 'API'),
    requestedBy: requester ? { id: str(requester.id), username: str(requester.username) } : null,
    automationRuleId: strOrNull(j.automationRuleId),
    timeoutMs: num(j.timeoutMs),
    expiresAt: isoRequired(j.expiresAt),
    createdAt: isoRequired(j.createdAt),
    publishedAt: iso(j.publishedAt),
    ackedAt: iso(j.ackedAt),
    executingAt: iso(j.executingAt),
    finishedAt: iso(j.finishedAt),
    errorCode: strOrNull(j.errorCode),
    errorMessage: strOrNull(j.errorMessage),
    result: result
      ? {
          success: bool(result.success),
          state: result.state,
          errorCode: strOrNull(result.errorCode),
          errorMessage: strOrNull(result.errorMessage),
          reportedAt: iso(result.reportedAt),
          receivedAt: iso(result.receivedAt),
          late: bool(result.late),
        }
      : null,
  }
}

export interface AutomationAction {
  component: string
  action: string
  params: JsonObject
}

export interface RuleCondition {
  operator: string
  value: unknown
  hysteresis: number | null
}

export interface AutomationRule {
  ruleId: string
  deviceId: string
  name: string
  description: string | null
  engine: string
  enabled: boolean
  version: number
  priority: number
  trigger: JsonObject
  condition: RuleCondition
  onTrue: AutomationAction[]
  onFalse: AutomationAction[]
  cooldownMs: number | null
  createdAt: string | null
  updatedAt: string | null
  automationVersion: number | null
}

export function parseAction(value: unknown): AutomationAction {
  const j = obj(value)
  return { component: str(j.component), action: str(j.action), params: obj(j.params) }
}

export function parseRule(value: unknown): AutomationRule {
  const j = obj(value)
  const c = obj(j.condition)
  return {
    ruleId: str(j.ruleId),
    deviceId: str(j.deviceId),
    name: str(j.name),
    description: strOrNull(j.description),
    engine: str(j.engine, 'BACKEND'),
    enabled: bool(j.enabled),
    version: num(j.version, 1),
    priority: num(j.priority),
    trigger: obj(j.trigger),
    condition: {
      operator: str(c.operator, 'eq'),
      value: c.value,
      hysteresis: numOrNull(c.hysteresis),
    },
    onTrue: arr(j.onTrue).map(parseAction),
    onFalse: arr(j.onFalse).map(parseAction),
    cooldownMs: numOrNull(j.cooldownMs),
    createdAt: iso(j.createdAt),
    updatedAt: iso(j.updatedAt),
    automationVersion: numOrNull(j.automationVersion),
  }
}

export interface AutomationLog {
  logId: string
  ruleId: string
  ruleName: string
  ruleVersion: number
  engine: string
  deviceId: string
  edge: string
  success: boolean
  errorCode: string | null
  triggeredAt: string
  detail: JsonObject | null
  createdAt: string | null
}

export function parseAutomationLog(value: unknown): AutomationLog {
  const j = obj(value)
  return {
    logId: str(j.logId),
    ruleId: str(j.ruleId),
    ruleName: str(j.ruleName),
    ruleVersion: num(j.ruleVersion),
    engine: str(j.engine, 'BACKEND'),
    deviceId: str(j.deviceId),
    edge: str(j.edge, 'activated'),
    success: bool(j.success),
    errorCode: strOrNull(j.errorCode),
    triggeredAt: isoRequired(j.triggeredAt),
    detail: j.detail === null || j.detail === undefined ? null : obj(j.detail),
    createdAt: iso(j.createdAt),
  }
}

export interface OperationLog {
  id: string
  userId: string | null
  username: string
  action: string
  resourceType: string
  resourceId: string | null
  method: string | null
  path: string | null
  ipAddress: string | null
  result: string
  errorCode: string | null
  requestId: string | null
  detail: JsonObject | null
  createdAt: string
}

export function parseOperationLog(value: unknown): OperationLog {
  const j = obj(value)
  return {
    id: str(j.id),
    userId: strOrNull(j.userId),
    username: str(j.username),
    action: str(j.action),
    resourceType: str(j.resourceType),
    resourceId: strOrNull(j.resourceId),
    method: strOrNull(j.method),
    path: strOrNull(j.path),
    ipAddress: strOrNull(j.ipAddress),
    result: str(j.result, 'SUCCESS'),
    errorCode: strOrNull(j.errorCode),
    requestId: strOrNull(j.requestId),
    detail: j.detail === null || j.detail === undefined ? null : obj(j.detail),
    createdAt: isoRequired(j.createdAt),
  }
}

export interface PageResult<T> {
  items: T[]
  page: number
  size: number
  total: number
  totalPages: number
}

export function parsePage<T>(value: unknown, parseItem: (value: unknown) => T): PageResult<T> {
  const j = obj(value)
  return {
    items: arr(j.items).map(parseItem),
    page: num(j.page, 1),
    size: num(j.size),
    total: num(j.total),
    totalPages: num(j.totalPages),
  }
}

export interface WsEvent {
  eventId: string
  type: string
  schemaVersion: string
  epoch: string
  sequence: number
  occurredAt: string
  deviceId: string
  data: JsonObject
}

export function parseWsEvent(value: unknown): WsEvent {
  const j = obj(value)
  return {
    eventId: str(j.eventId),
    type: str(j.type),
    schemaVersion: str(j.schemaVersion, '1.0'),
    epoch: str(j.epoch),
    sequence: num(j.sequence),
    occurredAt: isoRequired(j.occurredAt),
    deviceId: str(j.deviceId),
    data: obj(j.data),
  }
}

export interface TelemetryPoint {
  metric: string
  value: unknown
  unit: string
}

export interface TelemetryPush {
  deviceId: string
  messageId: string
  recordedAt: string
  receivedAt: string
  points: TelemetryPoint[]
}

export function telemetryPushFromEvent(event: WsEvent): TelemetryPush {
  const d = event.data
  return {
    deviceId: str(d.deviceId, event.deviceId),
    messageId: str(d.messageId),
    recordedAt: isoRequired(d.recordedAt),
    receivedAt: isoRequired(d.receivedAt ?? event.occurredAt),
    points: arr(d.points).map((p) => {
      const m = obj(p)
      return { metric: str(m.metric), value: m.value, unit: str(m.unit) }
    }),
  }
}

export interface DeviceStatePush {
  deviceId: string
  state: DeviceState
  reportedAt: string
  receivedAt: string
}

export function statePushFromEvent(event: WsEvent): DeviceStatePush {
  return {
    deviceId: str(event.data.deviceId, event.deviceId),
    state: parseDeviceState(event.data.state),
    reportedAt: isoRequired(event.data.reportedAt),
    receivedAt: isoRequired(event.data.receivedAt ?? event.occurredAt),
  }
}

export interface AvailabilityPush {
  deviceId: string
  availability: string
  online: boolean
  lastSeenAt: string | null
  availabilityChangedAt: string | null
  offlineThresholdMs: number | null
}

export function availabilityPushFromEvent(event: WsEvent): AvailabilityPush {
  const d = event.data
  return {
    deviceId: str(d.deviceId, event.deviceId),
    availability: str(d.availability, 'UNKNOWN'),
    online: bool(d.online),
    lastSeenAt: iso(d.lastSeenAt),
    availabilityChangedAt: iso(d.availabilityChangedAt),
    offlineThresholdMs: numOrNull(d.offlineThresholdMs),
  }
}
