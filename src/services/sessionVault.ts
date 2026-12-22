import { invoke } from '@tauri-apps/api/core'
import { parseUser, type AppUser } from '@/types/contracts'

export interface StoredSession {
  serverUrl: string
  token: string
  expiresAt: string
  user: AppUser
}

export interface SessionVault {
  load(): Promise<StoredSession | null>
  save(session: StoredSession): Promise<void>
  clear(): Promise<void>
}

export function parseStoredSession(raw: string): StoredSession | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const j = parsed as Record<string, unknown>
    if (typeof j.token !== 'string' || !j.token) return null
    if (typeof j.expiresAt !== 'string' || !j.expiresAt) return null
    if (typeof j.serverUrl !== 'string' || !j.serverUrl) return null
    if (typeof j.user !== 'object' || j.user === null) return null
    const user = parseUser(j.user)
    if (!user.id || !user.username) return null
    return { serverUrl: j.serverUrl, token: j.token, expiresAt: j.expiresAt, user }
  } catch {
    return null
  }
}

/** Desktop vault: Rust command encrypts the JSON envelope with Windows DPAPI. */
export class TauriSessionVault implements SessionVault {
  async load(): Promise<StoredSession | null> {
    const raw = await invoke<string | null>('load_session')
    return raw ? parseStoredSession(raw) : null
  }

  async save(session: StoredSession): Promise<void> {
    await invoke('save_session', { payload: JSON.stringify(session) })
  }

  async clear(): Promise<void> {
    await invoke('clear_session')
  }
}

/**
 * Browser preview / unit-test fallback. It keeps the session in memory only,
 * so no token ever lands in WebView localStorage or an unencrypted file.
 */
export class MemorySessionVault implements SessionVault {
  private session: StoredSession | null = null

  async load(): Promise<StoredSession | null> {
    return this.session
  }

  async save(session: StoredSession): Promise<void> {
    this.session = session
  }

  async clear(): Promise<void> {
    this.session = null
  }
}

export function hasTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

export function createSessionVault(): SessionVault {
  return hasTauriRuntime() ? new TauriSessionVault() : new MemorySessionVault()
}
