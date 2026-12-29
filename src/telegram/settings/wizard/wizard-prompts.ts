import type { CallbackCatalog } from '@/telegram/settings/CallbackCatalog'
import type { IRenderedPanel } from '@/telegram/settings/settings-types'

export function wizardPromptPanel(catalog: CallbackCatalog, text: string): IRenderedPanel {
  return {
    text,
    markup: {
      inline_keyboard: [[{ text: '❌ Отмена', callback_data: catalog.register({ type: 'wizard_cancel' }) }]],
    },
  }
}

export function modelAddedPanel(
  catalog: CallbackCatalog,
  providerId: string,
  modelId: string,
  displayName: string,
  isFavorite = false,
  isSttModel = false,
): IRenderedPanel {
  const rows = [
    [{ text: '💬 Включить для этого топика', callback_data: catalog.register({ type: 'model_use_topic', providerId, modelId }) }],
    [{ text: '⭐ Сделать по умолчанию', callback_data: catalog.register({ type: 'model_set_default', providerId, modelId }) }],
    [{ text: isFavorite ? '✅ В списке (/model) · Убрать' : '📌 Добавить в список (/model)', callback_data: catalog.register({ type: 'model_fav_toggle', providerId, modelId, name: displayName, returnTo: 'added' }) }],
  ]
  if (providerId.toLowerCase() === 'openrouter') {
    rows.push([{ text: isSttModel ? '✅ Голосовые (STT) · Сбросить на .env' : '🎙 Для голосовых (STT)', callback_data: catalog.register({ type: 'model_set_stt', providerId, modelId, name: displayName, returnTo: 'added' }) }])
  }
  rows.push([{ text: '🤖 Модели провайдера', callback_data: catalog.register({ type: 'models_provider', providerId, page: 0 }) }])
  return {
    text: `✅ Модель \`${providerId}/${modelId}\` (${displayName}) добавлена и загружена в OpenCode.`,
    markup: { inline_keyboard: rows },
  }
}

export function providerConnectedPanel(
  catalog: CallbackCatalog,
  providerId: string,
  title: string,
): IRenderedPanel {
  return {
    text: title,
    markup: {
      inline_keyboard: [
        [{ text: '🤖 Выбрать модель', callback_data: catalog.register({ type: 'models_provider', providerId, page: 0 }) }],
        [{ text: '+ Добавить модель (slug)', callback_data: catalog.register({ type: 'wizard_custom_model', providerId }) }],
      ],
    },
  }
}
