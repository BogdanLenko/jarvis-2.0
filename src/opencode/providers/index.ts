export { OpenCodeProviderService } from '@/opencode/providers/OpenCodeProviderService'
export type { IOpenCodeProviderServiceDeps } from '@/opencode/providers/OpenCodeProviderService'
export {
  FavoriteModelsStore,
  removeCustomModel,
  resolveOpenRouterApiKey,
  setDefaultModelInConfig,
  upsertCustomModel,
  upsertCustomProvider,
  validateModelId,
  validateProviderBaseUrl,
  validateProviderId,
  type IFavoriteModel,
  type IFavoriteModelsStore,
} from '@/opencode/providers/config'
export type {
  ICredentialSummary,
  ICustomModelInput,
  ICustomProviderInput,
  IIntegrationOAuthOption,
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
