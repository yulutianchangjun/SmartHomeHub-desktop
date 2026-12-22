<script setup lang="ts">
import { computed } from 'vue'
import { CircleAlert, RefreshCw, Signal, SignalHigh, WifiOff } from '@lucide/vue'
import { useRealtimeStore } from '@/stores/realtime'
import { formatClock } from '@/utils/format'

const realtime = useRealtimeStore()

const label = computed(() => {
  switch (realtime.phase) {
    case 'connected':
      return '实时连接'
    case 'connecting':
      return '正在连接'
    case 'reconnecting':
      return '重连中'
    case 'authFailed':
      return '认证失败'
    default:
      return '未连接'
  }
})

const description = computed(() => {
  switch (realtime.phase) {
    case 'connected':
      return 'WebSocket 推送通道在线，设备状态与遥测会自动刷新。'
    case 'connecting':
      return '正在与后端建立 STOMP over WebSocket 连接。'
    case 'reconnecting':
      return '实时连接暂时中断，正在按退避策略重连；当前页面仍可手动刷新。'
    case 'authFailed':
      return '实时通道鉴权失败，请重新登录。'
    default:
      return '实时通道未启动。'
  }
})
</script>

<template>
  <n-popover trigger="click" placement="bottom-end" :width="300" :show-arrow="false">
    <template #trigger>
      <button type="button" class="conn-pill" :class="`conn-${realtime.phase}`">
        <span class="conn-dot" aria-hidden="true"></span>
        <span>{{ label }}</span>
      </button>
    </template>
    <div class="conn-panel">
      <div class="conn-panel-head">
        <span class="conn-icon" :class="`conn-${realtime.phase}`">
          <SignalHigh v-if="realtime.phase === 'connected'" :size="18" />
          <WifiOff v-else-if="realtime.phase === 'idle' || realtime.phase === 'authFailed'" :size="18" />
          <RefreshCw v-else :size="18" />
        </span>
        <div>
          <p class="strong">{{ label }}</p>
          <p class="muted" style="font-size: 11.5px">STOMP 1.2 · /topic/events</p>
        </div>
      </div>
      <p class="conn-desc">{{ description }}</p>
      <div v-if="realtime.protocolUnsupported" class="conn-warn">
        <CircleAlert :size="14" />
        协议版本不受支持，正在使用 REST 快照兜底。
      </div>
      <dl class="conn-grid">
        <div>
          <dt>重连尝试</dt>
          <dd>{{ realtime.attempt }}</dd>
        </div>
        <div>
          <dt>最近事件</dt>
          <dd>{{ realtime.lastEventAt ? formatClock(realtime.lastEventAt) : '—' }}</dd>
        </div>
        <div>
          <dt>事件序号</dt>
          <dd>{{ realtime.lastSequence }}</dd>
        </div>
        <div>
          <dt>时间戳点数</dt>
          <dd>{{ realtime.resyncToken }}</dd>
        </div>
      </dl>
      <p v-if="realtime.lastError && realtime.phase !== 'connected'" class="conn-error">{{ realtime.lastError }}</p>
      <div class="conn-actions">
        <span class="muted" style="font-size: 11.5px"><Signal :size="12" /> 断线会自动重连</span>
        <n-button size="small" secondary @click="realtime.reconnectNow()">立即重连</n-button>
      </div>
    </div>
  </n-popover>
</template>

<style scoped>
.conn-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text-soft);
  border-radius: 999px;
  height: 36px;
  padding: 0 14px;
  font-size: 12px;
  font-weight: 650;
  transition: border-color 160ms ease, background 160ms ease;
}
.conn-pill:hover {
  border-color: var(--line-strong);
  background: var(--surface-soft);
}
.conn-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--faint);
}
.conn-connected .conn-dot {
  background: #19bd94;
  box-shadow: 0 0 0 4px rgba(25, 189, 148, 0.14);
}
.conn-reconnecting .conn-dot,
.conn-connecting .conn-dot {
  background: var(--amber);
  animation: conn-blink 1.2s ease-in-out infinite;
}
.conn-authFailed .conn-dot {
  background: var(--danger);
}
@keyframes conn-blink {
  50% {
    opacity: 0.35;
  }
}
.conn-panel {
  padding: 4px;
}
.conn-panel-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.conn-icon {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  background: var(--surface-tint);
  color: var(--muted);
}
.conn-icon.conn-connected {
  color: var(--brand-strong);
  background: var(--brand-soft);
}
.conn-icon.conn-authFailed {
  color: var(--danger);
  background: var(--danger-soft);
}
.conn-desc {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.65;
  margin: 12px 0 12px;
}
.conn-warn,
.conn-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  border-radius: 10px;
  background: var(--amber-soft);
  color: var(--amber);
  font-size: 11.5px;
  line-height: 1.5;
  padding: 8px 10px;
  margin-bottom: 10px;
}
.conn-error {
  background: var(--danger-soft);
  color: var(--danger);
}
.conn-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 0 0 12px;
}
.conn-grid div {
  border-radius: 10px;
  padding: 8px 10px;
  background: var(--surface-soft);
}
.conn-grid dt {
  color: var(--muted);
  font-size: 10.5px;
}
.conn-grid dd {
  margin: 2px 0 0;
  font-weight: 650;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.conn-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
}
.conn-actions span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
</style>
