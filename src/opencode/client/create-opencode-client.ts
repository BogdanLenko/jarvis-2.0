import { OpenCode, type OpenCodeClient } from '@opencode/client'
import type { IOpenCodeConfig } from '@/config/config-types'
import type { TOpenCodeFetch } from '@/opencode/client/opencode-types'

function toBunFetch(customFetch: TOpenCodeFetch): typeof globalThis.fetch {
  return Object.assign(
    (input: string | URL | Request, init?: RequestInit) => customFetch(input, init),
    { preconnect: globalThis.fetch.preconnect },
  )
}

const TRANSIENT_TRANSPORT_RE = /timed out|timeout|headers timeout|socket connection was closed|socket hang up|ECONNREFUSED|ECONNRESET|EPIPE|Unable to connect|fetch failed/i

export interface ITransientRetryOptions {
  maxAttempts?: number
  baseDelayMs?: number
  maxDelayMs?: number
  signal?: AbortSignal
}

export function isTransientTransportError(error: unknown): boolean {
  const err = error instanceof Error ? error : null
  const code = err && 'code' in err ? String(err.code ?? '') : ''
  const cause = err && 'cause' in err ? err.cause : undefined
  const causeCode = cause && typeof cause === 'object' && 'code' in cause ? String((cause as { code?: unknown }).code ?? '') : ''
  const causeMsg = cause instanceof Error ? cause.message : String(cause ?? '')
  return TRANSIENT_TRANSPORT_RE.test([err ? err.message : String(error), code, causeMsg, causeCode].join(' '))
}

function sleepWithAbort(delayMs: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve() }, delayMs)
    const onAbort = (): void => { clearTimeout(timer); resolve() }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export async function withTransientRetry<T>(
  operation: () => Promise<T>,
  options: ITransientRetryOptions = {},
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 8)
  const baseDelayMs = Math.max(1, options.baseDelayMs ?? 500)
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 3_000)
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation()
    } catch (error: unknown) {
      if (options.signal?.aborted || attempt >= maxAttempts || !isTransientTransportError(error)) throw error
      const delayMs = Math.min(maxDelayMs, baseDelayMs * attempt)
      await sleepWithAbort(delayMs, options.signal)
      if (options.signal?.aborted) throw error
    }
  }
}

export function createOpenCodeClient(
  config: Pick<IOpenCodeConfig, 'baseUrl' | 'password'>,
  customFetch?: TOpenCodeFetch,
): OpenCodeClient {
  const headers = config.password
    ? { Authorization: `Basic ${Buffer.from(`opencode:${config.password}`).toString('base64')}` }
    : undefined

  return OpenCode.make({
    baseUrl: config.baseUrl,
    ...(headers ? { headers } : {}),
    ...(customFetch ? { fetch: toBunFetch(customFetch) } : {}),
  })
}
