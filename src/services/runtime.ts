import { DEFAULT_SERVER_URL } from './serverUrl'

export interface ApiContext {
  serverUrl: string
  token: string | null
}

let current: ApiContext = { serverUrl: DEFAULT_SERVER_URL, token: null }

export function getApiContext(): ApiContext {
  return current
}

export function setApiContext(patch: Partial<ApiContext>): void {
  current = { ...current, ...patch }
}

export function resetApiContext(): void {
  current = { serverUrl: DEFAULT_SERVER_URL, token: null }
}
