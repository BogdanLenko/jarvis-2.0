import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import {
  isPlainObject,
  validateModelId,
  validateProviderBaseUrl,
  validateProviderId,
  type TJsonObject,
} from '@/opencode/providers/config/config-validation'
import type { ICustomModelInput, ICustomProviderInput, IOpenCodeAdminClient } from '@/opencode/providers/provider-types'

const SCHEMA_URL = 'https://opencode.ai/config.json'
const DEFAULT_COMPAT_PACKAGE = '@ai-sdk/openai-compatible'
const JSON_INDENT_SPACES = 2
const DIR_MODE_PRIVATE = 0o700
const FILE_MODE_SECRET = 0o600

async function assertNotSymlink(path: string): Promise<void> {
  try {
    const stat = await lstat(path)
    if (stat.isSymbolicLink()) throw new Error('OpenCode config path cannot be a symlink')
  } catch (error: unknown) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return
    throw error
  }
}

async function readConfigObject(configPath: string): Promise<TJsonObject> {
  await assertNotSymlink(configPath)
  try {
    const raw = await readFile(configPath, 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (!isPlainObject(parsed)) throw new Error('OpenCode config root must be a JSON object')
    return parsed
  } catch (error: unknown) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return { $schema: SCHEMA_URL }
    }
    throw error
  }
}

async function writeConfigObject(configPath: string, data: TJsonObject): Promise<void> {
  await assertNotSymlink(configPath)
  await mkdir(dirname(configPath), { recursive: true, mode: DIR_MODE_PRIVATE })
  const tempPath = `${configPath}.${randomUUID()}.tmp`
  await writeFile(tempPath, `${JSON.stringify(data, null, JSON_INDENT_SPACES)}\n`, {
    encoding: 'utf8',
    mode: FILE_MODE_SECRET,
  })
  await rename(tempPath, configPath)
}

function getProvidersMap(root: TJsonObject): TJsonObject {
  if (root.providers === undefined) return {}
  if (!isPlainObject(root.providers)) throw new Error('OpenCode config "providers" field must be an object')
  return { ...root.providers }
}

export async function upsertCustomProvider(configPath: string, input: ICustomProviderInput): Promise<void> {
  const id = validateProviderId(input.id)
  const baseURL = validateProviderBaseUrl(input.baseUrl)
  const root = await readConfigObject(configPath)
  const providers = getProvidersMap(root)
  const existing = isPlainObject(providers[id]) ? { ...providers[id] } : {}
  const existingSettings = isPlainObject(existing.settings) ? { ...existing.settings } : {}
  const apiKey = input.apiKey?.trim()
  const nextSettings: TJsonObject = { ...existingSettings, baseURL, ...(apiKey ? { apiKey } : {}) }

  providers[id] = {
    ...existing,
    name: input.name?.trim() || (typeof existing.name === 'string' ? existing.name : id),
    package: input.packageName?.trim() || (typeof existing.package === 'string' ? existing.package : DEFAULT_COMPAT_PACKAGE),
    settings: nextSettings,
  }
  await writeConfigObject(configPath, { ...root, $schema: root.$schema ?? SCHEMA_URL, providers })
}

export async function upsertCustomModel(configPath: string, input: ICustomModelInput): Promise<void> {
  const providerId = validateProviderId(input.providerId)
  const modelId = validateModelId(input.modelId)
  const root = await readConfigObject(configPath)
  const providers = getProvidersMap(root)
  const existingProvider = isPlainObject(providers[providerId]) ? { ...providers[providerId] } : {}
  const existingModels = isPlainObject(existingProvider.models) ? { ...existingProvider.models } : {}

  existingModels[modelId] = {
    ...(isPlainObject(existingModels[modelId]) ? existingModels[modelId] : {}),
    modelID: modelId,
    name: input.name?.trim() || modelId,
  }
  providers[providerId] = { ...existingProvider, models: existingModels }
  await writeConfigObject(configPath, { ...root, $schema: root.$schema ?? SCHEMA_URL, providers })
}

export async function removeCustomModel(configPath: string, providerId: string, modelId: string): Promise<boolean> {
  const validProvider = validateProviderId(providerId)
  const validModel = validateModelId(modelId)
  const root = await readConfigObject(configPath)
  const providers = getProvidersMap(root)
  const existingProvider = isPlainObject(providers[validProvider]) ? { ...providers[validProvider] } : null
  if (!existingProvider || !isPlainObject(existingProvider.models) || !(validModel in existingProvider.models)) {
    return false
  }
  const models = { ...existingProvider.models }
  delete models[validModel]
  providers[validProvider] = { ...existingProvider, models }
  await writeConfigObject(configPath, { ...root, $schema: root.$schema ?? SCHEMA_URL, providers })
  return true
}

export async function setDefaultModelInConfig(configPath: string, providerId: string, modelId: string): Promise<void> {
  const validProvider = validateProviderId(providerId)
  const validModel = validateModelId(modelId)
  const root = await readConfigObject(configPath)
  await writeConfigObject(configPath, { ...root, $schema: root.$schema ?? SCHEMA_URL, model: `${validProvider}/${validModel}` })
}

export async function resolveOpenRouterApiKey(
  client?: Pick<IOpenCodeAdminClient, 'credential'>,
  configPath?: string,
): Promise<string | undefined> {
  if (client?.credential) {
    try {
      const entries = await client.credential.list()
      const matches = entries.filter((entry) => entry.integrationID.toLowerCase() === 'openrouter' && entry.value.type === 'key' && entry.value.key.trim())
      const preferred = matches.find((entry) => entry.active) ?? matches[0]
      if (preferred && preferred.value.type === 'key') return preferred.value.key.trim()
    } catch { /* fallback to config file */ }
  }
  if (!configPath) return undefined
  try {
    const root = await readConfigObject(configPath)
    const providers = getProvidersMap(root)
    const orProvider = isPlainObject(providers.openrouter) ? providers.openrouter : null
    const settings = orProvider && isPlainObject(orProvider.settings) ? orProvider.settings : null
    return typeof settings?.apiKey === 'string' && settings.apiKey.trim() ? settings.apiKey.trim() : undefined
  } catch { return undefined }
}
