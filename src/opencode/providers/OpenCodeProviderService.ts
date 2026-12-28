import type { IOpenCodeModelRef } from '@/opencode/client/opencode-types'
import {
  removeCustomModel,
  setDefaultModelInConfig,
  upsertCustomModel,
  upsertCustomProvider,
} from '@/opencode/providers/config'
import {
  connectIntegrationKey,
  filterAndSortModels,
  mapCredentials,
  mapIntegration,
  mapModel,
  mapProvider,
  pollOAuthFlow,
  reloadBestEffort,
  resolveThreadCapabilities,
  scrubSecret,
  startOAuthFlow,
} from '@/opencode/providers/provider-helpers'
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
  IOpenCodeAdminClient,
  IOpenCodeProviderService,
  IProviderSummary,
} from '@/opencode/providers/provider-types'
import type { IThread } from '@/threads/thread-types'

export interface IOpenCodeProviderServiceDeps {
  client: IOpenCodeAdminClient
  configPath?: string
  isClone?: boolean
  getDefaultModelRef?: () => IOpenCodeModelRef | undefined
  onDefaultModelChanged?: (model: IOpenCodeModelRef) => void
  switchThreadModel?: (thread: IThread, model: IOpenCodeModelRef) => Promise<string>
}

export class OpenCodeProviderService implements IOpenCodeProviderService {
  constructor(private readonly deps: IOpenCodeProviderServiceDeps) {}

  canEditCustomConfig(): boolean {
    return Boolean(this.deps.configPath)
  }

  missingConfigHint(): string {
    const envVar = this.deps.isClone ? 'TEST_OPENCODE_CONFIG_PATH' : 'OPENCODE_CONFIG_PATH'
    return `Не задан путь к opencode.json (${envVar} в .env).`
  }

  async listIntegrations(): Promise<IIntegrationSummary[]> {
    return (await this.deps.client.integration.list()).data.map(mapIntegration)
  }

  async listProviders(): Promise<IProviderSummary[]> {
    return (await this.deps.client.provider.list()).data.map(mapProvider)
  }

  async listModels(filter?: IModelFilter): Promise<IModelSummary[]> {
    return filterAndSortModels((await this.deps.client.model.list()).data, filter)
  }

  async getDefaultModel(): Promise<IModelSummary | null> {
    const response = await this.deps.client.model.default()
    return response.data ? mapModel(response.data) : null
  }

  connectApiKey(integrationId: string, apiKey: string, label?: string): Promise<void> {
    return connectIntegrationKey(this.deps.client, integrationId, apiKey, label)
  }

  async listCredentials(integrationId?: string): Promise<ICredentialSummary[]> {
    return mapCredentials(await this.deps.client.credential.list(), integrationId)
  }

  async activateCredential(credentialId: string): Promise<void> {
    await this.deps.client.credential.activate({ credentialID: credentialId })
    await reloadBestEffort(this.deps.client)
  }

  async removeCredential(credentialId: string): Promise<void> {
    await this.deps.client.credential.remove({ credentialID: credentialId })
    await reloadBestEffort(this.deps.client)
  }

  startOAuth(integrationId: string, methodId: string): Promise<IOauthStartResult> {
    return startOAuthFlow(this.deps.client, integrationId, methodId)
  }

  pollOAuthStatus(integrationId: string, attemptId: string): Promise<IOauthStatusResult> {
    return pollOAuthFlow(this.deps.client, integrationId, attemptId)
  }

  async completeOAuth(integrationId: string, attemptId: string, code?: string): Promise<void> {
    await this.deps.client.integration.oauth.complete({ integrationID: integrationId, attemptID: attemptId, ...(code ? { code } : {}) })
    await reloadBestEffort(this.deps.client)
  }

  cancelOAuth(integrationId: string, attemptId: string): Promise<void> {
    return this.deps.client.integration.oauth.cancel({ integrationID: integrationId, attemptID: attemptId })
  }

  async addCustomProvider(input: ICustomProviderInput): Promise<void> {
    try {
      await upsertCustomProvider(this.requireConfigPath(), input)
      await this.deps.client.location.reload()
    } catch (error: unknown) {
      throw scrubSecret(error, input.apiKey)
    }
  }

  async addCustomModel(input: ICustomModelInput): Promise<void> {
    await upsertCustomModel(this.requireConfigPath(), input)
    await this.deps.client.location.reload()
  }

  async removeCustomModel(providerId: string, modelId: string): Promise<boolean> {
    const removed = await removeCustomModel(this.requireConfigPath(), providerId, modelId)
    if (removed) await this.deps.client.location.reload()
    return removed
  }

  selectModelForThread(thread: IThread, model: IOpenCodeModelRef): Promise<string> {
    if (!this.deps.switchThreadModel) throw new Error('Thread model switching is not configured')
    return this.deps.switchThreadModel(thread, model)
  }

  async setDefaultModel(model: IOpenCodeModelRef): Promise<void> {
    this.deps.onDefaultModelChanged?.(model)
    if (!this.deps.configPath) return
    await setDefaultModelInConfig(this.deps.configPath, model.providerID, model.id)
    await this.deps.client.location.reload()
  }

  getThreadInputCapabilities(thread: IThread): Promise<IModelInputCapabilities> {
    return resolveThreadCapabilities(this.deps.client, thread, this.deps.getDefaultModelRef?.())
  }

  private requireConfigPath(): string {
    if (!this.deps.configPath) throw new Error(this.missingConfigHint())
    return this.deps.configPath
  }
}
