import type { IActionContext } from '@/telegram/settings/actions/handle-model-action'
import type { TSettingsAction } from '@/telegram/settings/settings-types'
import { answerCallbackSafe, editPanel, sendPanel } from '@/telegram/settings/views'
import { providerConnectedPanel, wizardPromptPanel, type WizardSessionStore } from '@/telegram/settings/wizard'

export async function handleOAuthAction(
  ctx: IActionContext,
  wizards: WizardSessionStore,
  wizardKey: string,
  action: Extract<TSettingsAction, { type: 'provider_oauth_start' | 'provider_oauth_check' }>,
): Promise<void> {
  const { api, service, catalog, chatId, threadId, messageId, callbackQueryId } = ctx
  if (action.type === 'provider_oauth_start') {
    const started = await service.startOAuth(action.integrationId, action.methodId)
    if (started.paste || started.mode === 'code') {
      wizards.set(wizardKey, {
        kind: 'oauth_code',
        integrationId: action.integrationId,
        integrationName: action.name,
        attemptId: started.attemptId,
        expiresAt: wizards.nextExpiry(),
      })
      await sendPanel(api, chatId, threadId, wizardPromptPanel(
        catalog,
        `Откройте ссылку для входа в **${action.name}**:\n${started.url}\n\n${started.instructions}\nЗатем отправьте полученный код в чат:`,
      ))
    } else {
      await editPanel(api, chatId, messageId, {
        text: `Откройте ссылку для авторизации **${action.name}**:\n${started.url}\n\n${started.instructions}`,
        markup: {
          inline_keyboard: [
            [{
              text: '🔄 Проверить статус',
              callback_data: catalog.register({ type: 'provider_oauth_check', integrationId: action.integrationId, attemptId: started.attemptId, name: action.name }),
            }],
            [{ text: '← Назад', callback_data: catalog.register({ type: 'provider_view', providerId: action.integrationId, name: action.name }) }],
          ],
        },
      })
    }
    await answerCallbackSafe(api, callbackQueryId)
    return
  }
  const status = await service.pollOAuthStatus(action.integrationId, action.attemptId)
  if (status.status === 'complete') {
    await editPanel(api, chatId, messageId, providerConnectedPanel(catalog, action.integrationId, `✅ OAuth для **${action.name}** завершён.`))
    await answerCallbackSafe(api, callbackQueryId, 'Подключено')
    return
  }
  await answerCallbackSafe(
    api,
    callbackQueryId,
    status.status === 'failed' ? (status.message || 'Ошибка OAuth') : 'Авторизация ещё не завершена',
    true,
  )
}
