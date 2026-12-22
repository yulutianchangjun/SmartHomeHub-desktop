export type QueryValue = string | number | boolean | null | undefined

export class ApiError extends Error {
  code: string
  status: number
  details: unknown

  constructor(message: string, code = 'UNKNOWN', status = 0, details: unknown = undefined) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.details = details
  }
}

export class NetworkError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NetworkError'
  }
}

export interface RequestOptions {
  query?: Record<string, QueryValue>
  body?: unknown
  headers?: Record<string, string>
  timeoutMs?: number
}

export interface ApiClientConfig {
  baseUrl: () => string
  token: () => string | null
  fetchImpl?: typeof fetch
  timeoutMs?: number
}

export function buildQueryString(query?: Record<string, QueryValue>): string {
  if (!query) return ''
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue
    if (typeof value === 'string' && value.trim() === '') continue
    params.append(key, String(value))
  }
  const text = params.toString()
  return text ? `?${text}` : ''
}

/**
 * Small typed fetch wrapper for the envelope contract:
 * {success, code, message, data, timestamp, requestId}.
 * It never logs request/response bodies or bearer tokens.
 */
export class ApiClient {
  private readonly config: ApiClientConfig

  constructor(config: ApiClientConfig) {
    this.config = config
  }

  async request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
    const doFetch = this.config.fetchImpl ?? globalThis.fetch
    const url = `${this.config.baseUrl()}${path}${buildQueryString(options.query)}`
    const headers: Record<string, string> = { Accept: 'application/json', ...(options.headers ?? {}) }
    const token = this.config.token()
    if (token) headers.Authorization = `Bearer ${token}`

    const controller = new AbortController()
    const timeoutMs = options.timeoutMs ?? this.config.timeoutMs ?? 15000
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const init: RequestInit = { method, headers, signal: controller.signal }
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json'
      init.body = JSON.stringify(options.body)
    }

    let response: Response
    try {
      response = await doFetch(url, init)
    } catch (error) {
      const aborted = error instanceof DOMException && error.name === 'AbortError'
      throw new NetworkError(aborted ? '请求超时，请稍后重试' : '无法连接服务器，请确认服务和网络状态')
    } finally {
      clearTimeout(timer)
    }

    let text = ''
    let parsed: unknown = undefined
    try {
      text = await response.text()
      if (text) parsed = JSON.parse(text)
    } catch {
      throw new ApiError('服务器返回了无法解析的响应', 'BAD_RESPONSE', response.status)
    }

    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      const envelope = parsed as Record<string, unknown>
      if (response.ok && envelope.success === true) return envelope.data as T
      if (!response.ok || envelope.success === false) {
        const code = typeof envelope.code === 'string' ? envelope.code : 'HTTP_ERROR'
        const message =
          typeof envelope.message === 'string' && envelope.message
            ? envelope.message
            : `请求失败（HTTP ${response.status}）`
        throw new ApiError(message, code, response.status, envelope.data ?? envelope.details)
      }
    }
    if (!response.ok) throw new ApiError(`请求失败（HTTP ${response.status}）`, 'HTTP_ERROR', response.status)
    if (response.status === 204) return undefined as T
    if (parsed === undefined) throw new ApiError('服务器返回了空响应', 'BAD_RESPONSE', response.status)
    if (parsed !== null && typeof parsed === 'object' && 'data' in parsed) {
      return (parsed as Record<string, unknown>).data as T
    }
    return parsed as T
  }

  get<T>(path: string, query?: Record<string, QueryValue>): Promise<T> {
    return this.request<T>('GET', path, { query })
  }

  post<T>(path: string, body?: unknown, query?: Record<string, QueryValue>): Promise<T> {
    return this.request<T>('POST', path, { body, query })
  }

  put<T>(path: string, body?: unknown, query?: Record<string, QueryValue>): Promise<T> {
    return this.request<T>('PUT', path, { body, query })
  }

  patch<T>(path: string, body?: unknown, query?: Record<string, QueryValue>): Promise<T> {
    return this.request<T>('PATCH', path, { body, query })
  }

  delete<T>(path: string, query?: Record<string, QueryValue>): Promise<T> {
    return this.request<T>('DELETE', path, { query })
  }
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401
}

export function friendlyError(error: unknown): string {
  if (error instanceof ApiError || error instanceof NetworkError) {
    return error.message || '请求失败'
  }
  if (error instanceof Error && error.message) return error.message
  return '操作未完成，请稍后重试'
}

/** Validation detail from the backend (field -> message), if present. */
export function errorDetails(error: unknown): { field: string; message: string }[] {
  if (!(error instanceof ApiError) || typeof error.details !== 'object' || error.details === null) return []
  const root = error.details as Record<string, unknown>
  const errors = root.errors
  if (!Array.isArray(errors)) return []
  return errors
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item) => ({ field: String(item.field ?? ''), message: String(item.message ?? '') }))
    .filter((item) => item.message)
}
