import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { api } from '@/services/api'
import { friendlyError, isUnauthorized } from '@/services/http'
import {
  availabilityPushFromEvent,
  statePushFromEvent,
  telemetryPushFromEvent,
} from '@/services/wsEvents'
import {
  parseCommand,
  type CommandDto,
  type DeviceBinding,
  type DeviceEvent,
  type DeviceSummary,
  type DeviceView,
  type TelemetryHistory,
  type TelemetryLatest,
  type UnbindResult,
  type WsEvent,
} from '@/types/contracts'
import { useAuthStore } from './auth'

export const useDevicesStore = defineStore('devices', () => {
  const auth = useAuthStore()
  const devices = ref<DeviceSummary[]>([])
  const selectedId = ref<string | null>(null)
  const views = ref<Record<string, DeviceView>>({})
  const latest = ref<Record<string, TelemetryLatest[]>>({})
  const histories = ref<Record<string, Record<string, TelemetryHistory>>>({})
  const historyLoading = ref<Record<string, boolean>>({})
  const historyErrors = ref<Record<string, string | null>>({})
  const events = ref<Record<string, DeviceEvent[]>>({})
  const commands = ref<Record<string, CommandDto[]>>({})
  const loadingDevices = ref(false)
  const deviceListError = ref<string | null>(null)
  const detailLoading = ref<Record<string, boolean>>({})
  const detailErrors = ref<Record<string, string | null>>({})
  const eventsLoading = ref<Record<string, boolean>>({})
  const commandSubmitting = ref(false)
  const bindingSubmitting = ref(false)
  const bindingDialogOpen = ref(false)

  let epoch = 0
  const detailRequest: Record<string, number> = {}
  const historyRequest: Record<string, number> = {}

  watch(
    () => auth.sessionKey,
    () => {
      reset()
    },
  )

  function historyKey(id: string, metric: string): string {
    return `${id}|${metric}`
  }

  function reset() {
    epoch++
    devices.value = []
    selectedId.value = null
    views.value = {}
    latest.value = {}
    histories.value = {}
    historyLoading.value = {}
    historyErrors.value = {}
    events.value = {}
    commands.value = {}
    loadingDevices.value = false
    deviceListError.value = null
    detailLoading.value = {}
    detailErrors.value = {}
    eventsLoading.value = {}
    commandSubmitting.value = false
    bindingSubmitting.value = false
    bindingDialogOpen.value = false
  }

  function summaryFor(id: string): DeviceSummary | undefined {
    return devices.value.find((item) => item.deviceId === id) ?? views.value[id]?.summary
  }

  function viewFor(id: string): DeviceView | undefined {
    return views.value[id]
  }

  function latestFor(id: string): TelemetryLatest[] {
    return latest.value[id] ?? []
  }

  function latestMetric(id: string, metric: string): TelemetryLatest | undefined {
    return latest.value[id]?.find((item) => item.metric === metric)
  }

  function historyFor(id: string, metric: string): TelemetryHistory | undefined {
    return histories.value[id]?.[metric]
  }

  function eventsFor(id: string): DeviceEvent[] {
    return events.value[id] ?? []
  }

  function commandsFor(id: string): CommandDto[] {
    return commands.value[id] ?? []
  }

  function historyBusy(id: string, metric: string): boolean {
    return Boolean(historyLoading.value[historyKey(id, metric)])
  }

  async function loadDevices(): Promise<void> {
    if (!auth.isAuthenticated || loadingDevices.value) return
    const tokenAtStart = auth.token
    loadingDevices.value = true
    deviceListError.value = null
    try {
      const list = await api.getDevices()
      if (auth.token !== tokenAtStart) return
      devices.value = list
      let selected = selectedId.value
      if (!selected || !list.some((item) => item.deviceId === selected)) {
        selected = list.length ? list[0].deviceId : null
      }
      selectedId.value = selected
      loadingDevices.value = false
      if (selected) await loadDetail(selected, true)
    } catch (caught) {
      if (auth.token !== tokenAtStart) return
      loadingDevices.value = false
      if (isUnauthorized(caught)) {
        await auth.expire('登录已过期，请重新登录')
        return
      }
      deviceListError.value = friendlyError(caught)
    }
  }

  async function syncFromSnapshot(): Promise<void> {
    if (!auth.isAuthenticated) return
    await loadDevices()
  }

  async function selectDevice(id: string): Promise<void> {
    if (selectedId.value === id && views.value[id]) return
    selectedId.value = id
    await loadDetail(id, Boolean(views.value[id]))
  }

  function openBindingDialog(): void {
    bindingDialogOpen.value = true
  }

  async function bindDevice(sn: string): Promise<DeviceBinding> {
    const tokenAtStart = auth.token
    bindingSubmitting.value = true
    try {
      const binding = await api.bindDevice(sn)
      if (auth.token !== tokenAtStart) return binding
      await loadDevices()
      await selectDevice(binding.deviceId)
      return binding
    } catch (caught) {
      if (auth.token === tokenAtStart && isUnauthorized(caught)) {
        await auth.expire('登录已过期，请重新登录')
      }
      throw caught
    } finally {
      bindingSubmitting.value = false
    }
  }

  async function unbindDevice(deviceId: string): Promise<UnbindResult> {
    const tokenAtStart = auth.token
    bindingSubmitting.value = true
    try {
      const result = await api.unbindDevice(deviceId)
      if (auth.token !== tokenAtStart) return result
      await loadDevices()
      return result
    } catch (caught) {
      if (auth.token === tokenAtStart && isUnauthorized(caught)) {
        await auth.expire('登录已过期，请重新登录')
      }
      throw caught
    } finally {
      bindingSubmitting.value = false
    }
  }

  async function loadDetail(id: string, silent = false): Promise<void> {
    if (!auth.isAuthenticated) return
    const tokenAtStart = auth.token
    const current = (detailRequest[id] ?? 0) + 1
    detailRequest[id] = current
    if (!silent) {
      detailLoading.value = { ...detailLoading.value, [id]: true }
      detailErrors.value = { ...detailErrors.value, [id]: null }
    }
    try {
      const [view, latestList, eventsPage, commandsPage] = await Promise.all([
        api.getDevice(id),
        api.getLatestTelemetry(id),
        api.getEvents(id, { page: 1, size: 30 }),
        api.getCommands({ deviceId: id, page: 1, size: 30 }),
      ])
      if (auth.token !== tokenAtStart || detailRequest[id] !== current) return
      views.value = { ...views.value, [id]: view }
      latest.value = { ...latest.value, [id]: latestList }
      events.value = { ...events.value, [id]: eventsPage.items }
      commands.value = { ...commands.value, [id]: commandsPage.items }
      detailLoading.value = { ...detailLoading.value, [id]: false }
      detailErrors.value = { ...detailErrors.value, [id]: null }
      devices.value = devices.value.map((item) => (item.deviceId === id ? view.summary : item))
    } catch (caught) {
      if (auth.token !== tokenAtStart || detailRequest[id] !== current) return
      detailLoading.value = { ...detailLoading.value, [id]: false }
      if (isUnauthorized(caught)) {
        await auth.expire('登录已过期，请重新登录')
        return
      }
      detailErrors.value = { ...detailErrors.value, [id]: friendlyError(caught) }
    }
  }

  async function loadHistory(
    deviceId: string,
    metric: string,
    interval: string,
    from: Date,
    to: Date,
  ): Promise<void> {
    if (!auth.isAuthenticated) return
    const tokenAtStart = auth.token
    const key = historyKey(deviceId, metric)
    const current = (historyRequest[key] ?? 0) + 1
    historyRequest[key] = current
    historyLoading.value = { ...historyLoading.value, [key]: true }
    historyErrors.value = { ...historyErrors.value, [key]: null }
    try {
      const history = await api.getHistory({
        deviceId,
        metric,
        interval,
        from: from.toISOString(),
        to: to.toISOString(),
      })
      if (auth.token !== tokenAtStart || historyRequest[key] !== current) return
      histories.value = {
        ...histories.value,
        [deviceId]: { ...(histories.value[deviceId] ?? {}), [metric]: history },
      }
      historyLoading.value = { ...historyLoading.value, [key]: false }
    } catch (caught) {
      if (auth.token !== tokenAtStart || historyRequest[key] !== current) return
      historyLoading.value = { ...historyLoading.value, [key]: false }
      if (isUnauthorized(caught)) {
        await auth.expire('登录已过期，请重新登录')
        return
      }
      historyErrors.value = { ...historyErrors.value, [key]: friendlyError(caught) }
    }
  }

  async function loadEvents(id: string): Promise<void> {
    if (!auth.isAuthenticated) return
    const tokenAtStart = auth.token
    eventsLoading.value = { ...eventsLoading.value, [id]: true }
    try {
      const page = await api.getEvents(id, { page: 1, size: 30 })
      if (auth.token !== tokenAtStart) return
      events.value = { ...events.value, [id]: page.items }
      eventsLoading.value = { ...eventsLoading.value, [id]: false }
    } catch (caught) {
      if (auth.token !== tokenAtStart) return
      eventsLoading.value = { ...eventsLoading.value, [id]: false }
      if (isUnauthorized(caught)) await auth.expire('登录已过期，请重新登录')
    }
  }

  async function loadCommands(id: string): Promise<void> {
    if (!auth.isAuthenticated) return
    const tokenAtStart = auth.token
    try {
      const page = await api.getCommands({ deviceId: id, page: 1, size: 30 })
      if (auth.token !== tokenAtStart) return
      commands.value = { ...commands.value, [id]: page.items }
    } catch (caught) {
      if (isUnauthorized(caught)) await auth.expire('登录已过期，请重新登录')
    }
  }

  /** The HTTP 202 response is a pending command, never proof of success. */
  async function sendCommand(input: {
    deviceId: string
    component: string
    action: string
    params: Record<string, unknown>
    timeoutMs?: number
  }): Promise<CommandDto> {
    if (commandSubmitting.value) throw new Error('上一条命令仍在提交')
    commandSubmitting.value = true
    try {
      const command = await api.createCommand(input.deviceId, {
        component: input.component,
        action: input.action,
        params: input.params,
        timeoutMs: input.timeoutMs,
      })
      upsertCommand(command)
      return command
    } catch (caught) {
      if (isUnauthorized(caught)) await auth.expire('登录已过期，请重新登录')
      throw caught
    } finally {
      commandSubmitting.value = false
    }
  }

  function upsertCommand(command: CommandDto) {
    const id = command.deviceId
    const current = commands.value[id] ?? []
    const index = current.findIndex((item) => item.commandId === command.commandId)
    const next = [...current]
    if (index >= 0) next.splice(index, 1, command)
    else next.unshift(command)
    next.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    commands.value = { ...commands.value, [id]: next }
  }

  function applyEvent(event: WsEvent) {
    const id = event.deviceId || String(event.data.deviceId ?? '')
    if (!id) return
    try {
      if (event.type === 'telemetry.reading') {
        const push = telemetryPushFromEvent(event)
        const map = new Map<string, TelemetryLatest>()
        for (const item of latest.value[push.deviceId] ?? []) map.set(item.metric, item)
        for (const point of push.points) {
          map.set(point.metric, {
            deviceId: push.deviceId,
            metric: point.metric,
            value: point.value,
            unit: point.unit,
            recordedAt: push.recordedAt,
            receivedAt: push.receivedAt,
          })
        }
        latest.value = {
          ...latest.value,
          [push.deviceId]: [...map.values()].sort((a, b) => a.metric.localeCompare(b.metric)),
        }
      } else if (event.type === 'device.state') {
        const push = statePushFromEvent(event)
        const view = views.value[push.deviceId]
        if (!view) return
        const summary = { ...view.summary, stateReportedAt: push.reportedAt }
        views.value = {
          ...views.value,
          [push.deviceId]: { ...view, state: push.state, stateReceivedAt: push.receivedAt, summary },
        }
        devices.value = devices.value.map((item) =>
          item.deviceId === push.deviceId ? { ...item, stateReportedAt: push.reportedAt } : item,
        )
      } else if (event.type === 'device.availability') {
        const push = availabilityPushFromEvent(event)
        devices.value = devices.value.map((item) =>
          item.deviceId === push.deviceId
            ? {
                ...item,
                availability: push.availability,
                online: push.online,
                lastSeenAt: push.lastSeenAt,
                availabilityChangedAt: push.availabilityChangedAt,
              }
            : item,
        )
        const view = views.value[push.deviceId]
        if (view) {
          views.value = {
            ...views.value,
            [push.deviceId]: {
              ...view,
              summary: {
                ...view.summary,
                availability: push.availability,
                online: push.online,
                lastSeenAt: push.lastSeenAt,
                availabilityChangedAt: push.availabilityChangedAt,
              },
            },
          }
        }
      } else if (event.type === 'command.status') {
        upsertCommand(parseCommand(event.data))
      } else if (event.type === 'device.event') {
        if (id in events.value) void loadEvents(id)
      } else if (event.type === 'config.status') {
        if (views.value[id]) void loadDetail(id, true)
      }
    } catch {
      // A malformed push must not poison the projection; REST snapshot repairs it.
    }
  }

  return {
    devices,
    selectedId,
    views,
    latest,
    histories,
    historyLoading,
    historyErrors,
    events,
    commands,
    loadingDevices,
    deviceListError,
    detailLoading,
    detailErrors,
    eventsLoading,
    commandSubmitting,
    bindingSubmitting,
    bindingDialogOpen,
    historyKey,
    summaryFor,
    viewFor,
    latestFor,
    latestMetric,
    historyFor,
    eventsFor,
    commandsFor,
    historyBusy,
    loadDevices,
    syncFromSnapshot,
    selectDevice,
    openBindingDialog,
    bindDevice,
    unbindDevice,
    loadDetail,
    loadHistory,
    loadEvents,
    loadCommands,
    sendCommand,
    upsertCommand,
    applyEvent,
    reset,
  }
})
