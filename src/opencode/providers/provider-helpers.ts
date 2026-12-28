import type { IOpenCodeModelRef } from '@/opencode/client/opencode-types'
import type {
  ICredentialSummary,
  IIntegrationSummary,
  IModelFilter,
  IModelInputCapabilities,
  IModelSummary,
  IOauthStartResult,
  IOauthStatusResult,
  IOpenCodeAdminClient,
  IProviderSummary,
} from '@/opencode/providers/provider-types'
import type { IThread } from '@/threads/thread-types'

type TIntegrationEntry = Awaited<ReturnType<IOpenCodeAdminClient['integration']['list']>>['data'][number]
type TProviderEntry = Awaited<ReturnType<IOpenCodeAdminClient['provider']['list']>>['data'][number]
type TModelEntry = Awaited<ReturnType<IOpenCodeAdminClient['model']['list']>>['data'][number]
type TCredentialEntry = Awaited<ReturnType<IOpenCodeAdminClient['credential']['list']>>[number]

export function scrubSecret(error: unknown, secret?: string): Error {
  const raw = error instanceof Error ? error.message : 'OpenCode operation failed'
  return new Error(secret ? raw.split(secret).join('[REDACTED]') : raw)
}

export function mapIntegration(item: TIntegrationEntry): IIntegrationSummary {
  return {
    id: item.id,
    name: item.name,
    connectedCount: item.connections.length,
    hasKeyMethod: item.methods.some((method) => method.type === 'key'),
    oauthMethods: item.methods
      .filter((method): method is Extract<typeof method, { type: 'oauth' }> => method.type === 'oauth')
      .map((method) => ({ id: method.id, label: method.label })),
  }
}

export function mapProvider(item: TProviderEntry): IProviderSummary {
  return {
    id: item.id,
    name: item.name,
    activation: item.activation,
    ...(item.integrationID ? { integrationId: item.integrationID } : {}),
  }
}

export function mapModel(item: TModelEntry): IModelSummary {
  return { id: item.id, modelId: item.modelID, providerId: item.providerID, name: item.name, enabled: item.enabled }
}

export function filterAndSortModels(entries: TModelEntry[], filter?: IModelFilter): IModelSummary[] {
  const query = filter?.query?.trim().toLowerCase()
  return entries
    .map(mapModel)
    .filter((item) => (!filter?.providerId || item.providerId === filter.providerId)
      && (!query || item.id.toLowerCase().includes(query) || item.modelId.toLowerCase().includes(query)
        || item.name.toLowerCase().includes(query) || item.providerId.toLowerCase().includes(query)))
    .sort((left, right) => (Number(right.enabled) - Number(left.enabled)) || left.name.localeCompare(right.name))
}

export function mapCredentials(entries: TCredentialEntry[], integrationId?: string): ICredentialSummary[] {
  return entries
    .filter((entry) => !integrationId || entry.integrationID === integrationId)
    .map((entry) => ({
      id: entry.id,
      integrationId: entry.integrationID,
      label: entry.label,
      active: entry.active,
      type: entry.value.type,
    }))
}

export async function reloadBestEffort(client: IOpenCodeAdminClient): Promise<void> {
  await client.location.reload().catch(() => undefined)
}

export async function connectIntegrationKey(
  client: IOpenCodeAdminClient,
  integrationId: string,
  apiKey: string,
  label?: string,
): Promise<void> {
  const key = apiKey.trim()
  if (!key) throw new Error('API key must not be empty')
  try {
    await client.integration.connect.key({ integrationID: integrationId, key, ...(label ? { label } : {}) })
    await reloadBestEffort(client)
  } catch (error: unknown) {
    throw scrubSecret(error, key)
  }
}

export async function startOAuthFlow(
  client: IOpenCodeAdminClient,
  integrationId: string,
  methodId: string,
): Promise<IOauthStartResult> {
  const { data: attempt } = await client.integration.oauth.connect({ integrationID: integrationId, methodID: methodId })
  return { attemptId: attempt.attemptID, url: attempt.url, instructions: attempt.instructions, mode: attempt.mode, paste: attempt.paste === true }
}

export async function pollOAuthFlow(
  client: IOpenCodeAdminClient,
  integrationId: string,
  attemptId: string,
): Promise<IOauthStatusResult> {
  const response = await client.integration.oauth.status({ integrationID: integrationId, attemptID: attemptId })
  if (response.data.status === 'complete') {
    await reloadBestEffort(client)
    return { status: 'complete' }
  }
  return response.data.status === 'failed'
    ? { status: 'failed', message: response.data.message }
    : { status: 'pending' }
}

export function toModelSlug(model: IOpenCodeModelRef): string {
  return `${model.providerID}/${model.id}`
}

export async function resolveThreadCapabilities(
  client: IOpenCodeAdminClient,
  thread: IThread,
  fallbackModel?: IOpenCodeModelRef,
): Promise<IModelInputCapabilities> {
  let ref = fallbackModel
  try {
    if (thread.opencodeSessionId && client.session) {
      const session = await client.session.get({ sessionID: thread.opencodeSessionId })
      if (session.model) ref = { providerID: session.model.providerID, id: session.model.id }
    }
    const modelList = (await client.model.list()).data
    if (!ref) {
      const def = (await client.model.default()).data
      if (def) ref = { providerID: def.providerID, id: def.modelID }
    }
    const target = ref
    const matched = target
      ? modelList.find((item) => item.providerID === target.providerID && (item.modelID === target.id || item.id === target.id || item.id === `${target.providerID}/${target.id}`))
      : undefined
    if (matched) {
      const inputs = new Set(matched.capabilities.input.map((entry) => entry.toLowerCase()))
      return { modelRef: `${matched.providerID}/${matched.modelID}`, supportsImage: inputs.has('image'), supportsPdf: inputs.has('pdf'), supportsAudio: inputs.has('audio'), isKnown: true }
    }
  } catch { /* fallback */ }
  return { ...(ref ? { modelRef: `${ref.providerID}/${ref.id}` } : {}), supportsImage: true, supportsPdf: true, supportsAudio: false, isKnown: false }
}
