import { resolve, sep } from 'node:path'
import { loadAgentBackend, loadAntigravityConfig } from '@/antigravity/load-antigravity-config'
import type { IConfig, IOpenCodeConfig, IVoiceConfig, TEnvironment, TSttProtocol, TVoiceMode } from '@/config/config-types'

const DEFAULT_PROD_OPENCODE_URL = 'http://127.0.0.1:4096'
const DEFAULT_CLONE_OPENCODE_URL = 'http://127.0.0.1:4097'
const DEFAULT_OPENCODE_TIMEOUT_MS = 600_000
const DEFAULT_OPENCODE_RECONNECT_MS = 1_000
const DEFAULT_MAX_CONTEXT_TOKENS = 80_000
const DEFAULT_STT_BASE_URL = 'https://openrouter.ai/api/v1'
const DEFAULT_STT_MODEL = 'qwen/qwen3-asr-flash-2026-02-10'

function required(environment: TEnvironment, name: string): string {
  const value = environment[name]?.trim()
  if (!value) throw new Error(`Missing ${name}`)
  return value
}

function userId(value: string, name: string): number {
  if (!/^[1-9]\d*$/.test(value)) throw new Error(`Invalid ${name}`)
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed)) throw new Error(`Invalid ${name}`)
  return parsed
}

function overlaps(first: string, second: string): boolean {
  return first === second || first.startsWith(`${second}${sep}`) || second.startsWith(`${first}${sep}`)
}

function normalizeUrl(raw: string, name: string): string {
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error(`Invalid ${name}`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error(`Invalid ${name}`)
  return parsed.toString().replace(/\/+$/, '')
}

function parseIntSetting(raw: string | undefined, fallback: number, name: string, allowZero = false): number {
  const trimmed = raw?.trim()
  if (!trimmed) return fallback
  if (allowZero && trimmed === '0') return 0
  if (!/^[1-9]\d*$/.test(trimmed)) throw new Error(`Invalid ${name}`)
  const parsed = Number(trimmed)
  if (!Number.isSafeInteger(parsed)) throw new Error(`Invalid ${name}`)
  return parsed
}

function loadOpenCodeConfig(environment: TEnvironment, isClone: boolean, root: string): IOpenCodeConfig {
  const urlVar = isClone ? 'TEST_OPEN_CODE_BASE_URL' : 'OPEN_CODE_BASE_URL'
  const rawBaseUrl = environment[urlVar]?.trim() || (isClone ? DEFAULT_CLONE_OPENCODE_URL : DEFAULT_PROD_OPENCODE_URL)
  const baseUrl = normalizeUrl(rawBaseUrl, urlVar)
  if (isClone) {
    const prodUrl = normalizeUrl(environment.OPEN_CODE_BASE_URL?.trim() || DEFAULT_PROD_OPENCODE_URL, 'OPEN_CODE_BASE_URL')
    if (baseUrl === prodUrl) throw new Error('Clone OpenCode server URL must differ from production')
  }
  const configVar = isClone ? 'TEST_OPENCODE_CONFIG_PATH' : 'OPENCODE_CONFIG_PATH'
  const rawConfigPath = environment[configVar]?.trim()
  const configPath = rawConfigPath ? resolve(root, rawConfigPath) : undefined
  if (isClone && configPath) {
    const rawProdConfig = environment.OPENCODE_CONFIG_PATH?.trim()
    if (rawProdConfig && configPath === resolve(root, rawProdConfig)) {
      throw new Error('Clone OpenCode config path must differ from production')
    }
  }
  const providerID = environment.OPENCODE_MODEL_PROVIDER?.trim()
  const modelId = environment.OPENCODE_MODEL_ID?.trim()
  const model = providerID && modelId ? { providerID, id: modelId } : undefined
  const passwordVar = isClone ? 'TEST_OPENCODE_SERVER_PASSWORD' : 'OPENCODE_SERVER_PASSWORD'
  return {
    baseUrl,
    ...(model ? { model } : {}),
    ...(environment.OPENCODE_AGENT?.trim() ? { agent: environment.OPENCODE_AGENT.trim() } : {}),
    timeoutMs: parseIntSetting(environment.OPENCODE_TIMEOUT_MS, DEFAULT_OPENCODE_TIMEOUT_MS, 'OPENCODE_TIMEOUT_MS'),
    reconnectMs: parseIntSetting(environment.OPENCODE_RECONNECT_MS, DEFAULT_OPENCODE_RECONNECT_MS, 'OPENCODE_RECONNECT_MS'),
    maxContextTokens: parseIntSetting(environment.MAX_CONTEXT_TOKENS, DEFAULT_MAX_CONTEXT_TOKENS, 'MAX_CONTEXT_TOKENS', true),
    ...(environment[passwordVar]?.trim() ? { password: environment[passwordVar]?.trim() } : {}),
    ...(configPath ? { configPath } : {}),
  }
}

function loadVoiceConfig(environment: TEnvironment): IVoiceConfig {
  const mode = (environment.VOICE_MODE?.trim() || 'transcribe') as TVoiceMode
  if (mode !== 'auto' && mode !== 'native' && mode !== 'transcribe') throw new Error('Invalid VOICE_MODE')
  const sttProtocol = (environment.STT_PROTOCOL?.trim() || 'auto') as TSttProtocol
  if (sttProtocol !== 'auto' && sttProtocol !== 'openrouter-json' && sttProtocol !== 'openrouter-chat' && sttProtocol !== 'multipart') {
    throw new Error('Invalid STT_PROTOCOL')
  }
  const sttBaseUrl = normalizeUrl(environment.STT_API_BASE_URL?.trim() || DEFAULT_STT_BASE_URL, 'STT_API_BASE_URL')
  const sttApiKey = environment.STT_API_KEY?.trim()
    || (sttBaseUrl.includes('openrouter.ai') ? environment.OPENROUTER_API_KEY?.trim() : undefined)
  const sttLanguage = environment.STT_LANGUAGE?.trim() || undefined
  return {
    mode,
    sttBaseUrl,
    ...(sttApiKey ? { sttApiKey } : {}),
    sttModel: environment.STT_MODEL?.trim() || DEFAULT_STT_MODEL,
    sttProtocol,
    ...(sttLanguage ? { sttLanguage } : {}),
  }
}

function resolveTimezone(environment: TEnvironment): string {
  const candidate = environment.TZ?.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate })
    return candidate
  } catch {
    throw new Error('Invalid TZ')
  }
}

export function loadConfig(environment: TEnvironment, root = process.cwd()): IConfig {
  const mode = environment.BOT_CLONE_MODE || 'false'
  if (mode !== 'true' && mode !== 'false') throw new Error('Invalid BOT_CLONE_MODE')
  const isClone = mode === 'true'
  const prefix = isClone ? 'TEST_' : ''
  const token = required(environment, `${prefix}TELEGRAM_BOT_API_KEY`)
  const idName = `${prefix}ALLOWED_USER_ID`
  const id = environment[idName]?.trim() || (!isClone ? environment.USER_TELEGRAM_ID?.trim() : undefined)
  if (!id) throw new Error(`Missing ${idName}`)
  const databasePath = resolve(root, required(environment, `${prefix}DATABASE_PATH`))
  const workspacesDir = resolve(root, required(environment, `${prefix}WORKSPACES_DIR`))
  if (isClone) {
    if (token === environment.TELEGRAM_BOT_API_KEY?.trim()) throw new Error('Clone token must differ from production')
    const productionDatabase = environment.DATABASE_PATH && resolve(root, environment.DATABASE_PATH)
    const productionWorkspaces = environment.WORKSPACES_DIR && resolve(root, environment.WORKSPACES_DIR)
    if (productionDatabase && databasePath === productionDatabase) throw new Error('Clone database must differ from production')
    if (productionWorkspaces && overlaps(workspacesDir, productionWorkspaces)) throw new Error('Clone workspaces must not overlap production')
  }
  return {
    isClone,
    token,
    allowedUserId: userId(id, idName),
    databasePath,
    workspacesDir,
    telegramBaseUrl: environment.TELEGRAM_API_BASE_URL?.trim() || 'https://api.telegram.org',
    inboxTopicName: environment.INBOX_TOPIC_NAME?.trim() || 'Inbox',
    daemonTopicName: environment.DAEMON_TOPIC_NAME?.trim() || 'Daemon',
    timezone: resolveTimezone(environment),
    agentBackend: loadAgentBackend(environment),
    antigravity: loadAntigravityConfig(environment, workspacesDir),
    opencode: loadOpenCodeConfig(environment, isClone, root),
    voice: loadVoiceConfig(environment),
  }
}
