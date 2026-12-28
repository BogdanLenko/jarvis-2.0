function getTelegramInitData(): string {
  const tg = (window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram
  return tg?.WebApp?.initData ?? ''
}

export function buildRawFileUrl(scope: 'project' | 'global', path: string, project?: string): string {
  const params = new URLSearchParams({ scope, path })
  if (project) params.set('project', project)
  const initData = getTelegramInitData()
  if (initData) params.set('initData', initData)
  return `/api/files/raw?${params.toString()}`
}

export function buildEventsUrl(): string {
  const initData = getTelegramInitData()
  return initData ? `/api/events?initData=${encodeURIComponent(initData)}` : '/api/events'
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  const initData = getTelegramInitData()
  if (initData) headers.set('x-telegram-init-data', initData)
  if (init.body && !(init.body instanceof FormData) && !headers.has('content-type')) {
    headers.set('content-type', 'application/json')
  }
  const response = await fetch(url, { ...init, headers, credentials: 'same-origin' })
  const text = await response.text()
  const payload = text ? (JSON.parse(text) as unknown) : {}
  if (response.status === 401 && url !== '/api/auth/login') {
    window.dispatchEvent(new CustomEvent('jarvis:unauthorized'))
  }
  if (!response.ok) {
    const message = (payload as { error?: string }).error ?? `HTTP ${response.status}`
    throw new Error(message)
  }
  return payload as T
}

export const apiClient = {
  get: <T>(url: string): Promise<T> => requestJson<T>(url),
  post: <T>(url: string, body: unknown): Promise<T> =>
    requestJson<T>(url, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body) }),
  put: <T>(url: string, body: unknown): Promise<T> =>
    requestJson<T>(url, { method: 'PUT', body: JSON.stringify(body) }),
  patch: <T>(url: string, body: unknown): Promise<T> =>
    requestJson<T>(url, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: <T>(url: string, body: unknown): Promise<T> =>
    requestJson<T>(url, { method: 'DELETE', body: JSON.stringify(body) }),
}
