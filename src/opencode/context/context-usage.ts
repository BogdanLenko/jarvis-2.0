import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { TokenUsageInfo } from '@opencode/client'
import type { IOpenCodeModelRef } from '@/opencode/client/opencode-types'
import { isPlainObject, type TJsonObject } from '@/opencode/providers/config/config-validation'
import type {
  IInspectUsageOptions,
  IModelLimitCache,
  ISessionContextClient,
  ISessionTokenTotals,
  ISessionUsageSnapshot,
} from '@/opencode/context/context-types'

export const DEFAULT_MAX_CONTEXT_TOKENS = 80_000
export const DEFAULT_COMPACTION_KEEP_TOKENS = 16_000
const MODEL_WINDOW_RATIO = 0.75
const MODEL_CACHE_TTL_MS = 300_000
const USAGE_MESSAGE_LIMIT = 100
const SCHEMA_URL = 'https://opencode.ai/config.json'
const EMPTY_TOTALS: ISessionTokenTotals = { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 }

export function computeEffectiveContextLimit(configuredMaxTokens: number, modelContextWindow?: number): number | null {
  if (configuredMaxTokens <= 0) return null
  if (modelContextWindow && modelContextWindow > 0) {
    return Math.min(configuredMaxTokens, Math.floor(modelContextWindow * MODEL_WINDOW_RATIO))
  }
  return configuredMaxTokens
}

export function extractContextTokens(tokens: TokenUsageInfo): number {
  return tokens.input + tokens.cache.read + tokens.cache.write + tokens.output
}

function toTotals(tokens?: TokenUsageInfo): ISessionTokenTotals {
  if (!tokens) return { ...EMPTY_TOTALS }
  return { input: tokens.input, output: tokens.output, reasoning: tokens.reasoning, cacheRead: tokens.cache.read, cacheWrite: tokens.cache.write }
}

async function loadModelLimits(client: ISessionContextClient, cache?: IModelLimitCache, now: () => number = Date.now): Promise<IModelLimitCache['entries']> {
  if (!client.model) return []
  const currentTime = now()
  if (cache && cache.entries.length > 0 && currentTime - cache.loadedAt < MODEL_CACHE_TTL_MS) return cache.entries
  try {
    const entries = (await client.model.list()).data.map((item) => ({
      id: item.id, modelID: item.modelID, providerID: item.providerID, contextLimit: item.limit.context,
    }))
    if (cache) { cache.loadedAt = currentTime; cache.entries = entries }
    return entries
  } catch { return cache?.entries ?? [] }
}

function matchModelContextWindow(entries: IModelLimitCache['entries'], model?: IOpenCodeModelRef): number | undefined {
  if (!model) return undefined
  const slug = `${model.providerID}/${model.id}`
  const matched = entries.find(
    (item) => item.providerID === model.providerID && (item.modelID === model.id || item.id === model.id || item.id === slug),
  )
  return matched && matched.contextLimit > 0 ? matched.contextLimit : undefined
}

export async function inspectSessionUsage(
  client: ISessionContextClient,
  sessionId: string,
  configuredMaxTokens: number,
  options: IInspectUsageOptions = {},
): Promise<ISessionUsageSnapshot> {
  const [session, page] = await Promise.all([
    client.session.get({ sessionID: sessionId }).catch(() => null),
    client.message.list({ sessionID: sessionId, order: 'desc', limit: USAGE_MESSAGE_LIMIT }),
  ])
  const messages = page.data
  let contextTokens = 0
  let wasJustCompacted = false
  let lastAssistantMessageId: string | undefined
  let activeModel: IOpenCodeModelRef | undefined

  for (const message of messages) {
    if (message.type === 'compaction' && message.status === 'completed') {
      wasJustCompacted = true
      contextTokens = message.tokens?.output ?? 0
      break
    }
    if (message.type === 'assistant' && message.tokens !== undefined) {
      contextTokens = extractContextTokens(message.tokens)
      lastAssistantMessageId = message.id
      activeModel = { providerID: message.model.providerID, id: message.model.id }
      break
    }
  }

  const resolvedModel = activeModel ?? (session?.model ? { providerID: session.model.providerID, id: session.model.id } : options.fallbackModel)
  const entries = await loadModelLimits(client, options.modelCache, options.now)
  const modelContextWindow = matchModelContextWindow(entries, resolvedModel)
  const effectiveLimit = computeEffectiveContextLimit(configuredMaxTokens, modelContextWindow)
  const usagePercent = effectiveLimit && effectiveLimit > 0 ? Math.round((contextTokens / effectiveLimit) * 100) : null

  return {
    sessionId,
    ...(resolvedModel ? { modelRef: `${resolvedModel.providerID}/${resolvedModel.id}` } : {}),
    ...(modelContextWindow ? { modelContextWindow } : {}),
    contextTokens,
    effectiveLimit,
    usagePercent,
    sessionCostUsd: session?.cost ?? 0,
    sessionTokens: toTotals(session?.tokens),
    wasJustCompacted,
    hasMessages: messages.length > 0,
    ...(lastAssistantMessageId ? { lastAssistantMessageId } : {}),
  }
}

export async function ensureDefaultCompactionConfig(configPath: string): Promise<boolean> {
  try {
    const stat = await lstat(configPath)
    if (stat.isSymbolicLink()) throw new Error('OpenCode config path cannot be a symlink')
  } catch (error: unknown) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
  }
  let root: TJsonObject = { $schema: SCHEMA_URL }
  try {
    const parsed: unknown = JSON.parse(await readFile(configPath, 'utf8'))
    if (!isPlainObject(parsed)) throw new Error('OpenCode config root must be a JSON object')
    root = parsed
  } catch (error: unknown) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
  }
  if (root.compaction !== undefined) return false
  await mkdir(dirname(configPath), { recursive: true, mode: 0o700 })
  const next: TJsonObject = { ...root, $schema: root.$schema ?? SCHEMA_URL, compaction: { auto: true, keep: { tokens: DEFAULT_COMPACTION_KEEP_TOKENS } } }
  const tempPath = `${configPath}.${randomUUID()}.tmp`
  await writeFile(tempPath, `${JSON.stringify(next, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  await rename(tempPath, configPath)
  return true
}
