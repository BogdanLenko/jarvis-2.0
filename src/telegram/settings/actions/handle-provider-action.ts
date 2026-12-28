import type { IActionContext } from '@/telegram/settings/actions/handle-model-action'
import { handleOAuthAction } from '@/telegram/settings/actions/handle-oauth-action'
import type { TSettingsAction } from '@/telegram/settings/settings-types'
import {
  answerCallbackSafe,
  editPanel,
  renderCredentialsList,
  renderProviderDetail,
  renderProvidersHome,
  sendPanel,
} from '@/telegram/settings/views'
import { formatWizardKey, wizardPromptPanel, type WizardSessionStore } from '@/telegram/settings/wizard'

async function startCustomWizard(
  ctx: IActionContext,
  wizards: WizardSessionStore,
  wizardKey: string,
  action: Extract<TSettingsAction, { type: 'wizard_custom_model' | 'wizard_custom_provider' }>,
): Promise<void> {
  const { api, service, catalog, chatId, threadId, callbackQueryId } = ctx
  if (!service.canEditCustomConfig()) {
    await answerCallbackSafe(api, callbackQueryId, service.missingConfigHint(), true)
    return
  }
  if (action.type === 'wizard_custom_model') {
    if (action.providerId) {
      wizards.set(wizardKey, { kind: 'custom_model_slug', providerId: action.providerId, expiresAt: wizards.nextExpiry() })
      await sendPanel(api, chatId, threadId, wizardPromptPanel(
        catalog,
        `Провайдер: \`${action.providerId}\`\nВведите **slug модели** (например, \`anthropic/claude-sonnet-4\` или \`~google/gemini-pro-latest\`):`,
      ))
    } else {
      wizards.set(wizardKey, { kind: 'custom_model_provider', expiresAt: wizards.nextExpiry() })
      await sendPanel(api, chatId, threadId, wizardPromptPanel(
        catalog,
        'Введите **ID провайдера** (например, `openrouter`, `openai` или имя вашего кастомного провайдера):',
      ))
    }
    await answerCallbackSafe(api, callbackQueryId)
    return
  }
  wizards.set(wizardKey, { kind: 'custom_provider_id', expiresAt: wizards.nextExpiry() })
  await sendPanel(api, chatId, threadId, wizardPromptPanel(
    catalog,
    'Введите **ID нового провайдера** (латиница, цифры, `-` или `_`, например `openrouter-custom` или `local-vllm`):',
  ))
  await answerCallbackSafe(api, callbackQueryId)
}

export async function handleProviderAction(
  ctx: IActionContext,
  wizards: WizardSessionStore,
  action: TSettingsAction,
): Promise<boolean> {
  const { api, service, catalog, chatId, threadId, messageId, callbackQueryId } = ctx
  const wizardKey = formatWizardKey(chatId, threadId)
  if (action.type === 'providers_home') {
    const [integrations, providers] = await Promise.all([service.listIntegrations(), service.listProviders()])
    await editPanel(api, chatId, messageId, renderProvidersHome(catalog, integrations, providers, action.page))
    await answerCallbackSafe(api, callbackQueryId)
    return true
  }
  if (action.type === 'provider_view') {
    const integration = (await service.listIntegrations()).find((item) => item.id === action.providerId)
    await editPanel(api, chatId, messageId, renderProviderDetail(catalog, action.providerId, action.name, integration))
    await answerCallbackSafe(api, callbackQueryId)
    return true
  }
  if (action.type === 'provider_connect_key') {
    wizards.set(wizardKey, { kind: 'connect_key', integrationId: action.integrationId, integrationName: action.name, expiresAt: wizards.nextExpiry() })
    await sendPanel(api, chatId, threadId, wizardPromptPanel(
      catalog,
      `Отправьте **API-ключ** для **${action.name}** одним сообщением.\nПосле получения бот сразу удалит ваше сообщение с ключом.`,
    ))
    await answerCallbackSafe(api, callbackQueryId)
    return true
  }
  if (action.type === 'provider_oauth_start' || action.type === 'provider_oauth_check') {
    await handleOAuthAction(ctx, wizards, wizardKey, action)
    return true
  }
  if (action.type === 'provider_creds' || action.type === 'cred_activate' || action.type === 'cred_remove') {
    if (action.type === 'cred_activate') await service.activateCredential(action.credentialId)
    if (action.type === 'cred_remove') await service.removeCredential(action.credentialId)
    const creds = await service.listCredentials(action.integrationId)
    await editPanel(api, chatId, messageId, renderCredentialsList(catalog, action.integrationId, action.name, creds))
    await answerCallbackSafe(api, callbackQueryId, action.type === 'provider_creds' ? undefined : 'Обновлено')
    return true
  }
  if (action.type === 'wizard_custom_model' || action.type === 'wizard_custom_provider') {
    await startCustomWizard(ctx, wizards, wizardKey, action)
    return true
  }
  if (action.type === 'wizard_cancel') {
    wizards.clear(wizardKey)
    await editPanel(api, chatId, messageId, { text: 'Отменено.', markup: { inline_keyboard: [] } })
    await answerCallbackSafe(api, callbackQueryId, 'Отменено')
    return true
  }
  return false
}
