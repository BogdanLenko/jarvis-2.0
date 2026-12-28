import {
  validateModelId,
  validateProviderBaseUrl,
  validateProviderId,
  type IOpenCodeProviderService,
} from '@/opencode/providers'
import type { CallbackCatalog } from '@/telegram/settings/CallbackCatalog'
import type { TSettingsApi, TWizardState } from '@/telegram/settings/settings-types'
import { deleteMessageSafe, sendPanel } from '@/telegram/settings/views'
import { WizardSessionStore } from '@/telegram/settings/wizard/WizardSessionStore'
import { modelAddedPanel, providerConnectedPanel, wizardPromptPanel } from '@/telegram/settings/wizard/wizard-prompts'

export interface IWizardStepInput {
  api: TSettingsApi
  service: IOpenCodeProviderService
  catalog: CallbackCatalog
  wizards: WizardSessionStore
  key: string
  chatId: number
  threadId: number | null
  messageId: number
  text: string
  state: TWizardState
}

const SKIP_MARKER = '-'

async function deleteSecretWarning(api: TSettingsApi, chatId: number, messageId: number): Promise<string> {
  const deleted = await deleteMessageSafe(api, chatId, messageId)
  return deleted ? '' : '\n⚠️ Не удалось удалить сообщение с секретом — удалите его вручную.'
}

async function handleModelStep(input: IWizardStepInput): Promise<void> {
  const { api, service, catalog, wizards, key, chatId, threadId, text, state } = input
  if (state.kind === 'custom_model_provider') {
    const providerId = validateProviderId(text)
    wizards.set(key, { kind: 'custom_model_slug', providerId, expiresAt: wizards.nextExpiry() })
    await sendPanel(api, chatId, threadId, wizardPromptPanel(
      catalog,
      `Провайдер: \`${providerId}\`\nВведите **slug модели** (например, \`anthropic/claude-sonnet-4\` или \`~google/gemini-pro-latest\`):`,
    ))
    return
  }
  if (state.kind === 'custom_model_slug') {
    const modelId = validateModelId(text)
    wizards.set(key, { kind: 'custom_model_name', providerId: state.providerId, modelId, expiresAt: wizards.nextExpiry() })
    await sendPanel(api, chatId, threadId, wizardPromptPanel(
      catalog,
      `Slug: \`${modelId}\`\nВведите отображаемое название модели или \`-\`, чтобы использовать slug:`,
    ))
    return
  }
  if (state.kind === 'custom_model_name') {
    const displayName = text === SKIP_MARKER ? state.modelId : text
    await service.addCustomModel({ providerId: state.providerId, modelId: state.modelId, name: displayName })
    wizards.clear(key)
    await sendPanel(api, chatId, threadId, modelAddedPanel(catalog, state.providerId, state.modelId, displayName))
  }
}

async function handleProviderStep(input: IWizardStepInput): Promise<void> {
  const { api, service, catalog, wizards, key, chatId, threadId, messageId, text, state } = input
  if (state.kind === 'custom_provider_id') {
    const providerId = validateProviderId(text)
    wizards.set(key, { kind: 'custom_provider_url', providerId, expiresAt: wizards.nextExpiry() })
    await sendPanel(api, chatId, threadId, wizardPromptPanel(
      catalog,
      `ID провайдера: \`${providerId}\`\nВведите **Base URL** (например, \`https://api.example.com/v1\`):`,
    ))
    return
  }
  if (state.kind === 'custom_provider_url') {
    const baseUrl = validateProviderBaseUrl(text)
    wizards.set(key, { kind: 'custom_provider_key', providerId: state.providerId, baseUrl, expiresAt: wizards.nextExpiry() })
    await sendPanel(api, chatId, threadId, wizardPromptPanel(
      catalog,
      `Endpoint: \`${baseUrl}\`\nОтправьте **API-ключ** (сообщение будет сразу удалено) или \`-\`, если ключ не нужен:`,
    ))
    return
  }
  if (state.kind === 'custom_provider_key') {
    const apiKey = text === SKIP_MARKER ? undefined : text
    const warning = apiKey ? await deleteSecretWarning(api, chatId, messageId) : ''
    wizards.set(key, {
      kind: 'custom_provider_model',
      providerId: state.providerId,
      baseUrl: state.baseUrl,
      ...(apiKey ? { apiKey } : {}),
      expiresAt: wizards.nextExpiry(),
    })
    await sendPanel(api, chatId, threadId, wizardPromptPanel(
      catalog,
      `Введите первый **slug модели** для этого провайдера или \`-\`, чтобы пропустить:${warning}`,
    ))
    return
  }
  if (state.kind === 'custom_provider_model') {
    const modelId = text === SKIP_MARKER ? undefined : validateModelId(text)
    await service.addCustomProvider({ id: state.providerId, baseUrl: state.baseUrl, apiKey: state.apiKey })
    if (modelId) {
      await service.addCustomModel({ providerId: state.providerId, modelId })
    }
    wizards.clear(key)
    const panel = modelId
      ? modelAddedPanel(catalog, state.providerId, modelId, modelId)
      : providerConnectedPanel(catalog, state.providerId, `✅ Провайдер \`${state.providerId}\` добавлен.`)
    await sendPanel(api, chatId, threadId, panel)
  }
}

export async function runWizardStep(input: IWizardStepInput): Promise<void> {
  const { api, service, catalog, wizards, key, chatId, threadId, messageId, text, state } = input
  if (state.kind === 'connect_key') {
    const warning = await deleteSecretWarning(api, chatId, messageId)
    await service.connectApiKey(state.integrationId, text)
    wizards.clear(key)
    await sendPanel(
      api,
      chatId,
      threadId,
      providerConnectedPanel(catalog, state.integrationId, `✅ Ключ для **${state.integrationName}** подключён.${warning}`),
    )
    return
  }
  if (state.kind === 'oauth_code') {
    const warning = await deleteSecretWarning(api, chatId, messageId)
    await service.completeOAuth(state.integrationId, state.attemptId, text)
    wizards.clear(key)
    await sendPanel(
      api,
      chatId,
      threadId,
      providerConnectedPanel(catalog, state.integrationId, `✅ OAuth для **${state.integrationName}** завершён.${warning}`),
    )
    return
  }
  if (state.kind.startsWith('custom_model_')) {
    await handleModelStep(input)
    return
  }
  await handleProviderStep(input)
}
