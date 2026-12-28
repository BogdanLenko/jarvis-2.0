import type { IOpenCodeProviderService } from '@/opencode/providers'
import type { CallbackCatalog } from '@/telegram/settings/CallbackCatalog'
import type { TSettingsAction, TSettingsApi } from '@/telegram/settings/settings-types'
import { answerCallbackSafe, editPanel, renderModelDetail, renderModelList, renderModelsHome } from '@/telegram/settings/views'
import type { IThread } from '@/threads/thread-types'

export interface IActionContext {
  api: TSettingsApi
  service: IOpenCodeProviderService
  catalog: CallbackCatalog
  chatId: number
  threadId: number | null
  messageId: number
  callbackQueryId: string
  resolveThread: (threadId: number | null) => Promise<IThread>
}

export async function handleModelAction(ctx: IActionContext, action: TSettingsAction): Promise<boolean> {
  const { api, service, catalog, chatId, threadId, messageId, callbackQueryId } = ctx
  if (action.type === 'models_home') {
    const [providers, defaultModel] = await Promise.all([service.listProviders(), service.getDefaultModel()])
    await editPanel(api, chatId, messageId, renderModelsHome(catalog, providers, defaultModel, action.page))
    await answerCallbackSafe(api, callbackQueryId)
    return true
  }
  if (action.type === 'models_provider') {
    const models = await service.listModels({ providerId: action.providerId })
    const panel = renderModelList(
      catalog,
      `Модели: ${action.providerId}`,
      models,
      action.page,
      { type: 'models_home', page: 0 },
      (page) => ({ type: 'models_provider', providerId: action.providerId, page }),
      action.providerId,
    )
    await editPanel(api, chatId, messageId, panel)
    await answerCallbackSafe(api, callbackQueryId)
    return true
  }
  if (action.type === 'models_search') {
    const models = await service.listModels({ query: action.query })
    const panel = renderModelList(
      catalog,
      `Поиск: ${action.query}`,
      models,
      action.page,
      { type: 'models_home', page: 0 },
      (page) => ({ type: 'models_search', query: action.query, page }),
    )
    await editPanel(api, chatId, messageId, panel)
    await answerCallbackSafe(api, callbackQueryId)
    return true
  }
  if (action.type === 'model_view') {
    const panel = renderModelDetail(catalog, action.providerId, action.modelId, action.name, service.canEditCustomConfig())
    await editPanel(api, chatId, messageId, panel)
    await answerCallbackSafe(api, callbackQueryId)
    return true
  }
  if (action.type === 'model_use_topic') {
    const thread = await ctx.resolveThread(threadId)
    await service.selectModelForThread(thread, { providerID: action.providerId, id: action.modelId })
    await answerCallbackSafe(api, callbackQueryId, `Включена модель ${action.modelId}`, false)
    return true
  }
  if (action.type === 'model_set_default') {
    await service.setDefaultModel({ providerID: action.providerId, id: action.modelId })
    await answerCallbackSafe(api, callbackQueryId, `По умолчанию: ${action.providerId}/${action.modelId}`, false)
    return true
  }
  if (action.type === 'model_remove_custom') {
    const removed = await service.removeCustomModel(action.providerId, action.modelId)
    const models = await service.listModels({ providerId: action.providerId })
    const panel = renderModelList(
      catalog,
      `Модели: ${action.providerId}`,
      models,
      0,
      { type: 'models_home', page: 0 },
      (page) => ({ type: 'models_provider', providerId: action.providerId, page }),
      action.providerId,
    )
    await editPanel(api, chatId, messageId, panel)
    await answerCallbackSafe(api, callbackQueryId, removed ? 'Модель удалена из конфига' : 'Модель не найдена среди кастомных', !removed)
    return true
  }
  return false
}
