const configuredDefault = (
  (import.meta.env.VITE_SMARTHOMEHUB_SERVER_URL as string | undefined) ??
  (import.meta.env.VITE_SMART_ENV_SERVER_URL as string | undefined)
)?.trim()

/** Desktop preview default. The user can change this at login and in settings. */
export const DEFAULT_SERVER_URL = configuredDefault || 'http://127.0.0.1:8080'

/**
 * Normalises what a person types into a server URL. We deliberately reject
 * credentials, fragments and query strings: they would end up in logs or in a
 * connection URL and are never part of the deployment contract.
 */
export function normalizeServerUrl(raw: string): string {
  let text = raw.trim()
  if (!text) throw new Error('请输入服务器地址')
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(text)) text = `http://${text}`

  let url: URL
  try {
    url = new URL(text)
  } catch {
    throw new Error('服务器地址格式不正确')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('服务器地址必须使用 http 或 https')
  }
  if (url.username || url.password) throw new Error('服务器地址不能包含用户名或密码')
  if (url.search || url.hash) throw new Error('服务器地址不能包含查询参数或锚点')

  let path = url.pathname.replace(/\/+$/, '')
  if (path.endsWith('/api/v1')) path = path.slice(0, -'/api/v1'.length).replace(/\/+$/, '')
  return `${url.protocol}//${url.host}${path}`
}

export function apiBaseFor(serverUrl: string): string {
  return `${normalizeServerUrl(serverUrl)}/api/v1`
}

/** STOMP 1.2 endpoint served by Spring on the same origin (no SockJS). */
export function wsUrlFor(serverUrl: string): string {
  return `${normalizeServerUrl(serverUrl)}/ws/v1`
}
