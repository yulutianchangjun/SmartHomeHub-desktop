import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { api } from '@/services/api'
import { friendlyError, isUnauthorized } from '@/services/http'
import { setApiContext } from '@/services/runtime'
import { normalizeServerUrl, DEFAULT_SERVER_URL } from '@/services/serverUrl'
import {
  createSessionVault,
  type StoredSession,
} from '@/services/sessionVault'
import type { AppUser } from '@/types/contracts'

export type SessionPhase = 'booting' | 'signedOut' | 'signedIn'

const vault = createSessionVault()

function expiresAtMs(value: string): number {
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export const useAuthStore = defineStore('auth', () => {
  const phase = ref<SessionPhase>('booting')
  const serverUrl = ref(DEFAULT_SERVER_URL)
  const token = ref<string | null>(null)
  const expiresAt = ref<string | null>(null)
  const user = ref<AppUser | null>(null)
  const error = ref<string | null>(null)
  const notice = ref<string | null>(null)
  const busy = ref(false)
  let expiryTimer: ReturnType<typeof setTimeout> | null = null

  const isAuthenticated = computed(
    () => phase.value === 'signedIn' && token.value !== null && user.value !== null,
  )
  const isAdmin = computed(() => user.value?.role === 'ADMIN')
  /** Used by the realtime store to notice a new server/token pair. */
  const sessionKey = computed(() =>
    isAuthenticated.value ? `${serverUrl.value}|${token.value}` : '',
  )

  function clearExpiryTimer() {
    if (expiryTimer !== null) {
      clearTimeout(expiryTimer)
      expiryTimer = null
    }
  }

  function scheduleExpiry() {
    clearExpiryTimer()
    if (!expiresAt.value) return
    const remaining = expiresAtMs(expiresAt.value) - Date.now()
    if (remaining <= 0) return
    // setTimeout clamps very large delays; re-check after max int is unnecessary
    // here because access tokens live minutes, but guard anyway.
    const delay = Math.min(remaining, 2_147_000_000)
    expiryTimer = setTimeout(() => {
      if (expiresAt.value && expiresAtMs(expiresAt.value) <= Date.now()) {
        void expire('登录已过期，请重新登录')
      } else scheduleExpiry()
    }, delay)
  }

  async function persist() {
    if (!token.value || !expiresAt.value || !user.value) return
    const record: StoredSession = {
      serverUrl: serverUrl.value,
      token: token.value,
      expiresAt: expiresAt.value,
      user: user.value,
    }
    try {
      await vault.save(record)
      notice.value = null
    } catch {
      notice.value = '登录成功，但当前环境无法安全保存会话；重启后需要重新登录'
    }
  }

  async function clearSession(message: string | null): Promise<void> {
    clearExpiryTimer()
    const previousServer = serverUrl.value
    token.value = null
    expiresAt.value = null
    user.value = null
    phase.value = 'signedOut'
    error.value = message
    setApiContext({ serverUrl: previousServer, token: null })
    try {
      await vault.clear()
    } catch {
      // Best-effort: an unavailable vault must not keep the in-memory login.
    }
  }

  async function expire(reason = '登录已过期，请重新登录'): Promise<void> {
    await clearSession(reason)
  }

  async function restore(): Promise<void> {
    phase.value = 'booting'
    error.value = null
    notice.value = null
    let stored: StoredSession | null = null
    try {
      stored = await vault.load()
    } catch {
      stored = null
    }
    if (!stored) {
      phase.value = 'signedOut'
      setApiContext({ serverUrl: serverUrl.value, token: null })
      return
    }

    let normalized: string
    try {
      normalized = normalizeServerUrl(stored.serverUrl)
    } catch {
      await clearSession(null)
      return
    }
    if (expiresAtMs(stored.expiresAt) <= Date.now()) {
      serverUrl.value = normalized
      await clearSession('登录已过期，请重新登录')
      return
    }

    serverUrl.value = normalized
    token.value = stored.token
    expiresAt.value = stored.expiresAt
    user.value = stored.user
    phase.value = 'signedIn'
    setApiContext({ serverUrl: normalized, token: stored.token })
    scheduleExpiry()

    // Confirm with the server when reachable. If the network is down the
    // cached session stays usable for reading; the backend is still the only
    // authority for every write and for 401 responses.
    const restoredToken = stored.token
    try {
      const fresh = await api.me()
      if (token.value !== restoredToken) return
      user.value = fresh
      await persist()
    } catch (caught) {
      if (token.value !== restoredToken) return
      if (isUnauthorized(caught)) await expire('登录已过期，请重新登录')
      else notice.value = friendlyError(caught)
    }
  }

  async function login(username: string, password: string, serverInput: string): Promise<boolean> {
    if (busy.value) return false
    const name = username.trim()
    if (!name || !password) {
      error.value = '请输入用户名和密码'
      return false
    }
    busy.value = true
    error.value = null
    notice.value = null
    try {
      const normalized = normalizeServerUrl(serverInput)
      serverUrl.value = normalized
      setApiContext({ serverUrl: normalized, token: null })
      const result = await api.login(name, password)
      if (!result.accessToken) throw new Error('服务器未返回登录凭证')
      token.value = result.accessToken
      expiresAt.value = result.expiresAt
      user.value = result.user
      phase.value = 'signedIn'
      setApiContext({ serverUrl: normalized, token: result.accessToken })
      scheduleExpiry()
      await persist()
      return true
    } catch (caught) {
      if (token.value === null) {
        phase.value = 'signedOut'
        setApiContext({ token: null })
      } else {
        // Session was created but the save failed; stay logged in with notice.
        return true
      }
      error.value = friendlyError(caught)
      return false
    } finally {
      busy.value = false
    }
  }

  async function logout(): Promise<void> {
    await clearSession(null)
  }

  function clearError() {
    error.value = null
  }

  return {
    phase,
    serverUrl,
    token,
    expiresAt,
    user,
    error,
    notice,
    busy,
    isAuthenticated,
    isAdmin,
    sessionKey,
    restore,
    login,
    logout,
    expire,
    clearError,
  }
})
