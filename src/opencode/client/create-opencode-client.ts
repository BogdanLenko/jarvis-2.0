import { OpenCode, type OpenCodeClient } from '@opencode/client'
import type { IOpenCodeConfig } from '@/config/config-types'
import type { TOpenCodeFetch } from '@/opencode/client/opencode-types'

function toBunFetch(customFetch: TOpenCodeFetch): typeof globalThis.fetch {
  return Object.assign(
    (input: string | URL | Request, init?: RequestInit) => customFetch(input, init),
    { preconnect: globalThis.fetch.preconnect },
  )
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
