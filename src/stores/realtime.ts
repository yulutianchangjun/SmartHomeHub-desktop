import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { wsUrlFor } from '@/services/serverUrl'
import { header, encodeFrame, StompFrameParser, type StompFrame } from '@/services/stomp'
import { isSupportedSchema, nextBackoff, SUPPORTED_EVENT_TYPES } from '@/services/wsEvents'
import { RealtimeSequenceTracker } from '@/services/realtimeTracker'
import { parseWsEvent } from '@/types/contracts'
import { useAuthStore } from './auth'
import { useAutomationStore } from './automation'
import { useDevicesStore } from './devices'

export type RealtimePhase = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'authFailed'

export const useRealtimeStore = defineStore('realtime', () => {
  const auth = useAuthStore()
  const phase = ref<RealtimePhase>('idle')
  const attempt = ref(0)
  const resyncToken = ref(0)
  const epoch = ref<string | null>(null)
  const lastSequence = ref(0)
  const lastError = ref<string | null>(null)
  const protocolUnsupported = ref(false)
  const lastEventAt = ref(0)
  const connected = computed(() => phase.value === 'connected')

  let socket: WebSocket | null = null
  let parser = new StompFrameParser()
  const tracker = new RealtimeSequenceTracker()
  let generation = 0
  let attemptCount = 0
  let started = false
  let credentialsKey = ''
  let lastFrameAt = 0
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let connectTimer: ReturnType<typeof setTimeout> | null = null
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null
  let watchdogTimer: ReturnType<typeof setInterval> | null = null

  watch(
    () => auth.sessionKey,
    () => syncSession(),
    { immediate: true },
  )

  function clearTimers() {
    if (retryTimer !== null) clearTimeout(retryTimer)
    if (connectTimer !== null) clearTimeout(connectTimer)
    if (heartbeatTimer !== null) clearInterval(heartbeatTimer)
    if (watchdogTimer !== null) clearInterval(watchdogTimer)
    retryTimer = null
    connectTimer = null
    heartbeatTimer = null
    watchdogTimer = null
  }

  function dropTransport() {
    clearTimers()
    const current = socket
    socket = null
    if (current) {
      current.onopen = null
      current.onmessage = null
      current.onerror = null
      current.onclose = null
      try {
        current.close()
      } catch {
        // already closed
      }
    }
  }

  function syncSession() {
    if (!started) started = true
    const key = auth.sessionKey
    if (key === credentialsKey) return
    credentialsKey = key
    generation++
    dropTransport()
    tracker.reset()
    attemptCount = 0
    phase.value = 'idle'
    attempt.value = 0
    lastSequence.value = 0
    epoch.value = null
    lastError.value = null
    protocolUnsupported.value = false
    if (key !== '') {
      beginConnect(null)
    }
  }

  function beginConnect(error: string | null) {
    const token = auth.token
    if (!token) return
    if (retryTimer !== null) {
      clearTimeout(retryTimer)
      retryTimer = null
    }
    generation++
    const currentGeneration = generation
    parser = new StompFrameParser()
    phase.value = attemptCount === 0 ? 'connecting' : 'reconnecting'
    attempt.value = attemptCount
    if (error !== null) lastError.value = error
    else if (attemptCount === 0) lastError.value = null
    const url = wsUrlFor(auth.serverUrl)
    let ws: WebSocket
    try {
      ws = new WebSocket(url)
    } catch {
      handleDrop(currentGeneration, '无法建立实时连接')
      return
    }
    socket = ws
    ws.onopen = () => {
      if (currentGeneration !== generation) return
      lastFrameAt = Date.now()
      try {
        ws.send(
          encodeFrame('CONNECT', {
            'accept-version': '1.2',
            host: new URL(url).host,
            Authorization: `Bearer ${token}`,
            'heart-beat': '10000,10000',
          }),
        )
      } catch {
        handleDrop(currentGeneration, '无法建立实时连接')
        return
      }
      connectTimer = setTimeout(() => handleDrop(currentGeneration, '实时连接超时'), 12_000)
    }
    ws.onmessage = (event) => onRawData(event.data, currentGeneration)
    ws.onerror = () => handleDrop(currentGeneration, '实时连接异常')
    ws.onclose = () => handleDrop(currentGeneration, '实时连接已断开')
  }

  function onRawData(data: unknown, currentGeneration: number) {
    if (currentGeneration !== generation) return
    if (typeof data !== 'string') return
    lastFrameAt = Date.now()
    let frames: StompFrame[]
    try {
      frames = parser.addChunk(data)
    } catch {
      protocolFailure(currentGeneration, '实时消息格式错误')
      return
    }
    for (const frame of frames) {
      onFrame(frame, currentGeneration)
      if (currentGeneration !== generation) break
    }
  }

  function onFrame(frame: StompFrame, currentGeneration: number) {
    if (frame.command === 'CONNECTED') onConnected(currentGeneration)
    else if (frame.command === 'MESSAGE') onMessage(frame)
    else if (frame.command === 'ERROR') {
      const code = header(frame, 'code') ?? ''
      const message = header(frame, 'message') ?? frame.body
      if (code.startsWith('AUTH_')) authFailed(currentGeneration)
      else protocolFailure(currentGeneration, message || '实时连接被服务器拒绝')
    }
  }

  function onConnected(currentGeneration: number) {
    if (currentGeneration !== generation) return
    if (connectTimer !== null) clearTimeout(connectTimer)
    connectTimer = null
    attemptCount = 0
    tracker.reset()
    epoch.value = null
    lastSequence.value = 0
    protocolUnsupported.value = false
    phase.value = 'connected'
    attempt.value = 0
    lastError.value = null
    resyncToken.value++
    try {
      socket?.send(
        encodeFrame('SUBSCRIBE', {
          id: 'sub-0',
          destination: '/topic/events',
          ack: 'auto',
        }),
      )
    } catch {
      handleDrop(currentGeneration, '订阅实时事件失败')
      return
    }
    startHeartbeat(currentGeneration)
  }

  function startHeartbeat(currentGeneration: number) {
    if (heartbeatTimer !== null) clearInterval(heartbeatTimer)
    if (watchdogTimer !== null) clearInterval(watchdogTimer)
    heartbeatTimer = setInterval(() => {
      if (currentGeneration !== generation || phase.value !== 'connected') return
      try {
        socket?.send('\n')
      } catch {
        handleDrop(currentGeneration, '实时连接心跳发送失败')
      }
    }, 10_000)
    watchdogTimer = setInterval(() => {
      if (currentGeneration !== generation || phase.value !== 'connected') return
      if (Date.now() - lastFrameAt > 25_000) handleDrop(currentGeneration, '实时连接心跳超时')
    }, 1_000)
  }

  function onMessage(frame: StompFrame) {
    if (protocolUnsupported.value) return
    let decoded: unknown
    try {
      decoded = JSON.parse(frame.body)
    } catch {
      protocolFailure(generation, '实时事件不是合法 JSON')
      return
    }
    const event = parseWsEvent(decoded)
    if (!event.eventId) return
    if (!isSupportedSchema(event.schemaVersion)) {
      protocolUnsupported.value = true
      resyncToken.value++
      lastError.value = '实时协议版本不兼容，已回退到 REST 轮询'
      return
    }
    const decision = tracker.accept(event)
    epoch.value = tracker.epoch
    lastSequence.value = tracker.lastSequence
    if (decision.needsResync) resyncToken.value++
    if (!decision.accepted) return
    lastEventAt.value = Date.now()
    if (!SUPPORTED_EVENT_TYPES.has(event.type)) return
    try {
      useDevicesStore().applyEvent(event)
      if (event.type === 'automation.log') useAutomationStore().applyLogEvent(event)
    } catch {
      // A malformed projection must not take down the socket.
    }
  }

  function protocolFailure(currentGeneration: number, message: string) {
    if (currentGeneration !== generation) return
    handleDrop(currentGeneration, message)
  }

  function authFailed(currentGeneration: number) {
    if (currentGeneration !== generation) return
    generation++
    dropTransport()
    phase.value = 'authFailed'
    lastError.value = '实时连接认证失败'
    void auth.expire('登录已过期，请重新登录')
  }

  function handleDrop(currentGeneration: number, reason: string) {
    if (currentGeneration !== generation) return
    generation++
    dropTransport()
    attemptCount++
    const delay = nextBackoff(attemptCount)
    phase.value = 'reconnecting'
    attempt.value = attemptCount
    lastError.value = reason
    retryTimer = setTimeout(() => beginConnect(reason), delay)
  }

  function reconnectNow() {
    if (!auth.token) return
    generation++
    dropTransport()
    attemptCount = 0
    tracker.reset()
    epoch.value = null
    lastSequence.value = 0
    beginConnect(null)
  }

  function stop() {
    generation++
    dropTransport()
    phase.value = 'idle'
  }

  return {
    phase,
    attempt,
    resyncToken,
    epoch,
    lastSequence,
    lastError,
    protocolUnsupported,
    lastEventAt,
    connected,
    reconnectNow,
    stop,
  }
})
