import type { AntigravityBridge } from '@/antigravity/bridge/AntigravityBridge'
import type { IOpenCodeModelRef } from '@/opencode/client/opencode-types'
import type {
  ICredentialSummary,
  ICustomModelInput,
  ICustomProviderInput,
  IIntegrationSummary,
  IModelFilter,
  IModelInputCapabilities,
  IModelSummary,
  IOauthStartResult,
  IOauthStatusResult,
  IOpenCodeProviderService,
  IProviderSummary,
} from '@/opencode/providers/provider-types'
import type { IThread } from '@/threads/thread-types'

const PROVIDER_ID = 'antigravity'
const MANAGED_BY_AGY_MSG = 'Бэкенд Google Antigravity использует подписку (`agy login --no-browser`). Чтобы добавлять API-ключи и сторонних провайдеров, верните AGENT_BACKEND=opencode.'
const FOREIGN_MODEL_MSG = 'Эта модель относится к OpenCode — выберите модель Google Antigravity в /model_settings.'

export interface IAntigravityProviderServiceDeps {
  bridge: AntigravityBridge
  binary: string
  checkAuthStatus?: () => Promise<boolean>
}

async function defaultCheckAuthStatus(binary: string): Promise<boolean> {
  try {
    const proc = Bun.spawn([binary, 'login', '--status'], { stdout: 'ignore', stderr: 'ignore' })
    return (await proc.exited) === 0
  } catch { return false }
}

export async function listModelsFromAgyCli(binary: string): Promise<Array<{ modelId: string; name: string }>> {
  const proc = Bun.spawn([binary, 'models'], { stdout: 'pipe', stderr: 'pipe' })
  const text = (await new Response(proc.stdout).text()).replace(/\x1b\[[0-9;?]*[A-Za-z]|\r[^\n]*/g, '')
  await proc.exited
  const models: Array<{ modelId: string; name: string }> = []
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim(); if (!line || line.startsWith('Fetching')) continue
    const match = line.match(/^([a-z0-9._-]+)\s+(.+)$/i)
    if (match?.[1] && match[2]) models.push({ modelId: match[1], name: match[2].trim() })
  }
  return models
}

export class AntigravityProviderService implements IOpenCodeProviderService {
  constructor(private readonly deps: IAntigravityProviderServiceDeps) {}

  canEditCustomConfig(): boolean { return false }
  missingConfigHint(): string { return MANAGED_BY_AGY_MSG }

  async listIntegrations(): Promise<IIntegrationSummary[]> {
    const isSignedIn = await this.isSignedIn()
    return [{
      id: PROVIDER_ID, name: 'Google Antigravity',
      connectedCount: isSignedIn ? 1 : 0, hasKeyMethod: false, oauthMethods: [],
    }]
  }

  async listProviders(): Promise<IProviderSummary[]> {
    const tier = this.deps.bridge.getTierName()
    return [{
      id: PROVIDER_ID,
      name: tier ? `Google Antigravity (${tier})` : 'Google Antigravity',
      activation: 'enabled', integrationId: PROVIDER_ID,
    }]
  }

  async listModels(filter?: IModelFilter): Promise<IModelSummary[]> {
    if (filter?.providerId && filter.providerId !== PROVIDER_ID) return []
    const query = filter?.query?.trim().toLowerCase()
    const models = await this.deps.bridge.listModels()
    return models
      .map((model): IModelSummary => ({
        id: `${PROVIDER_ID}/${model.modelId}`, modelId: model.modelId,
        providerId: PROVIDER_ID, name: model.name, enabled: true,
      }))
      .filter((model) => !query || model.modelId.toLowerCase().includes(query) || model.name.toLowerCase().includes(query))
  }

  async getDefaultModel(): Promise<IModelSummary | null> {
    await this.deps.bridge.loadSettings()
    const modelId = this.deps.bridge.getDefaultModelId()
    if (!modelId) return null
    const match = (await this.deps.bridge.listModels().catch(() => [])).find((item) => item.modelId === modelId)
    return {
      id: `${PROVIDER_ID}/${modelId}`, modelId,
      providerId: PROVIDER_ID, name: match?.name ?? modelId, enabled: true,
    }
  }

  async listCredentials(integrationId?: string): Promise<ICredentialSummary[]> {
    if (integrationId && integrationId !== PROVIDER_ID) return []
    const isSignedIn = await this.isSignedIn()
    if (!isSignedIn) return []
    const tier = this.deps.bridge.getTierName()
    return [{
      id: 'agy-google-oauth', integrationId: PROVIDER_ID,
      label: tier ? `Google Account (${tier})` : 'Google Account',
      active: true, type: 'oauth',
    }]
  }

  async selectModelForThread(thread: IThread, model: IOpenCodeModelRef): Promise<string> {
    if (model.providerID !== PROVIDER_ID) throw new Error(FOREIGN_MODEL_MSG)
    return this.deps.bridge.switchThreadModel(thread, model)
  }

  async setDefaultModel(model: IOpenCodeModelRef): Promise<void> {
    if (model.providerID !== PROVIDER_ID) throw new Error(FOREIGN_MODEL_MSG)
    await this.deps.bridge.setDefaultModelId(model.id)
  }

  async getThreadInputCapabilities(thread: IThread): Promise<IModelInputCapabilities> {
    const modelId = this.deps.bridge.getSessionModelId(thread.opencodeSessionId)
    return {
      ...(modelId ? { modelRef: `${PROVIDER_ID}/${modelId}` } : {}),
      supportsImage: true, supportsPdf: true, supportsAudio: true, isKnown: true,
    }
  }

  connectApiKey(_integrationId: string, _apiKey: string, _label?: string): Promise<void> { return Promise.reject(new Error(MANAGED_BY_AGY_MSG)) }
  activateCredential(_credentialId: string): Promise<void> { return Promise.reject(new Error(MANAGED_BY_AGY_MSG)) }
  removeCredential(_credentialId: string): Promise<void> { return Promise.reject(new Error(MANAGED_BY_AGY_MSG)) }
  startOAuth(_integrationId: string, _methodId: string): Promise<IOauthStartResult> { return Promise.reject(new Error(MANAGED_BY_AGY_MSG)) }
  pollOAuthStatus(_integrationId: string, _attemptId: string): Promise<IOauthStatusResult> { return Promise.reject(new Error(MANAGED_BY_AGY_MSG)) }
  completeOAuth(_integrationId: string, _attemptId: string, _code?: string): Promise<void> { return Promise.reject(new Error(MANAGED_BY_AGY_MSG)) }
  cancelOAuth(_integrationId: string, _attemptId: string): Promise<void> { return Promise.reject(new Error(MANAGED_BY_AGY_MSG)) }
  addCustomProvider(_input: ICustomProviderInput): Promise<void> { return Promise.reject(new Error(MANAGED_BY_AGY_MSG)) }
  addCustomModel(_input: ICustomModelInput): Promise<void> { return Promise.reject(new Error(MANAGED_BY_AGY_MSG)) }
  removeCustomModel(_providerId: string, _modelId: string): Promise<boolean> { return Promise.reject(new Error(MANAGED_BY_AGY_MSG)) }

  private isSignedIn(): Promise<boolean> {
    return this.deps.checkAuthStatus ? this.deps.checkAuthStatus() : defaultCheckAuthStatus(this.deps.binary)
  }
}
