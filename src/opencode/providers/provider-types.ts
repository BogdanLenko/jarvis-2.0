import type { OpenCodeClient } from '@opencode/client'
import type { IOpenCodeModelRef } from '@/opencode/client/opencode-types'
import type { IThread } from '@/threads/thread-types'

export interface IOpenCodeAdminClient {
  integration: Pick<OpenCodeClient['integration'], 'list' | 'get' | 'connect' | 'oauth'>
  credential: Pick<OpenCodeClient['credential'], 'list' | 'create' | 'activate' | 'remove'>
  provider: Pick<OpenCodeClient['provider'], 'list' | 'get'>
  model: Pick<OpenCodeClient['model'], 'list' | 'default'>
  location: Pick<OpenCodeClient['location'], 'reload'>
  session?: Pick<OpenCodeClient['session'], 'get'>
}

export interface IModelInputCapabilities {
  modelRef?: string
  supportsImage: boolean
  supportsPdf: boolean
  supportsAudio: boolean
  isKnown: boolean
}

export interface IIntegrationOAuthOption {
  id: string
  label: string
}

export interface IIntegrationSummary {
  id: string
  name: string
  connectedCount: number
  hasKeyMethod: boolean
  oauthMethods: IIntegrationOAuthOption[]
}

export interface IProviderSummary {
  id: string
  name: string
  activation: 'auto' | 'enabled' | 'disabled'
  integrationId?: string
}

export interface IModelSummary {
  id: string
  modelId: string
  providerId: string
  name: string
  enabled: boolean
}

export interface ICredentialSummary {
  id: string
  integrationId: string
  label: string
  active: boolean
  type: string
}

export interface ICustomProviderInput {
  id: string
  name?: string
  baseUrl: string
  packageName?: string
  apiKey?: string
}

export interface ICustomModelInput {
  providerId: string
  modelId: string
  name?: string
}

export interface IOauthStartResult {
  attemptId: string
  url: string
  instructions: string
  mode: 'auto' | 'code'
  paste: boolean
}

export interface IOauthStatusResult {
  status: 'pending' | 'complete' | 'failed'
  message?: string
}

export interface IModelFilter {
  providerId?: string
  query?: string
}

export interface IOpenCodeProviderService {
  canEditCustomConfig(): boolean
  missingConfigHint(): string
  listIntegrations(): Promise<IIntegrationSummary[]>
  listProviders(): Promise<IProviderSummary[]>
  listModels(filter?: IModelFilter): Promise<IModelSummary[]>
  getDefaultModel(): Promise<IModelSummary | null>
  connectApiKey(integrationId: string, apiKey: string, label?: string): Promise<void>
  listCredentials(integrationId?: string): Promise<ICredentialSummary[]>
  activateCredential(credentialId: string): Promise<void>
  removeCredential(credentialId: string): Promise<void>
  startOAuth(integrationId: string, methodId: string): Promise<IOauthStartResult>
  pollOAuthStatus(integrationId: string, attemptId: string): Promise<IOauthStatusResult>
  completeOAuth(integrationId: string, attemptId: string, code?: string): Promise<void>
  cancelOAuth(integrationId: string, attemptId: string): Promise<void>
  addCustomProvider(input: ICustomProviderInput): Promise<void>
  addCustomModel(input: ICustomModelInput): Promise<void>
  removeCustomModel(providerId: string, modelId: string): Promise<boolean>
  selectModelForThread(thread: IThread, model: IOpenCodeModelRef): Promise<string>
  setDefaultModel(model: IOpenCodeModelRef): Promise<void>
  getThreadInputCapabilities(thread: IThread): Promise<IModelInputCapabilities>
}
