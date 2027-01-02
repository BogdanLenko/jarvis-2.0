import { join } from 'node:path'
import type { IAntigravityConfig, TAgentBackend, TEnvironment } from '@/config/config-types'

const DEFAULT_ANTIGRAVITY_TIMEOUT_MS = 600_000

export function loadAgentBackend(environment: TEnvironment): TAgentBackend {
  const raw = environment.AGENT_BACKEND?.trim().toLowerCase() || 'opencode'
  if (raw === 'antigravity' || raw === 'opencode') return raw
  throw new Error('Invalid AGENT_BACKEND')
}

export function loadAntigravityConfig(
  environment: TEnvironment,
  workspacesDir: string,
): IAntigravityConfig {
  const rawTimeout = environment.ANTIGRAVITY_TIMEOUT_MS?.trim()
  let timeoutMs = DEFAULT_ANTIGRAVITY_TIMEOUT_MS
  if (rawTimeout) {
    if (!/^[1-9]\d*$/.test(rawTimeout)) throw new Error('Invalid ANTIGRAVITY_TIMEOUT_MS')
    const parsed = Number(rawTimeout)
    if (!Number.isSafeInteger(parsed)) throw new Error('Invalid ANTIGRAVITY_TIMEOUT_MS')
    timeoutMs = parsed
  }
  const model = environment.ANTIGRAVITY_MODEL?.trim() || undefined
  const geminiDir = environment.ANTIGRAVITY_GEMINI_DIR?.trim() || undefined
  const appDataDir = environment.ANTIGRAVITY_APP_DATA_DIR?.trim() || undefined
  return {
    binary: environment.ANTIGRAVITY_BIN?.trim() || 'agy',
    ...(model ? { model } : {}),
    timeoutMs,
    ...(geminiDir ? { geminiDir } : {}),
    ...(appDataDir ? { appDataDir } : {}),
    extraDirs: [join(workspacesDir, 'hub')],
    sandbox: environment.ANTIGRAVITY_SANDBOX === 'true',
  }
}
