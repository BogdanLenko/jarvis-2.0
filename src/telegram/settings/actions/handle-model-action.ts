import type { IFavoriteModelsStore, IOpenCodeProviderService } from '@/opencode/providers'
import type { CallbackCatalog } from '@/telegram/settings/CallbackCatalog'
import type { TSettingsAction, TSettingsApi } from '@/telegram/settings/settings-types'
import { answerCallbackSafe, editPanel, renderFavoritesPanel, renderModelDetail, renderModelList, renderModelsHome } from '@/telegram/settings/views'
import { modelAddedPanel } from '@/telegram/settings/wizard/wizard-prompts'
import type { IThread } from '@/threads/thread-types'

export interface IActionContext {
  api: TSettingsApi; service: IOpenCodeProviderService; favorites: IFavoriteModelsStore
  defaultSttModel?: string; catalog: CallbackCatalog; chatId: number; threadId: number | null
  messageId: number; callbackQueryId: string; resolveThread: (threadId: number | null) => Promise<IThread>
}

export async function handleModelAction(ctx: IActionContext, action: TSettingsAction): Promise<boolean> {
  const { api, service, favorites, catalog, chatId, threadId, messageId, callbackQueryId } = ctx
  const getSttLabel = async () => {
    const saved = await favorites.getSttModel()
    return saved ? `${saved.modelId} (Telegram)` : ctx.defaultSttModel ? `${ctx.defaultSttModel} (из .env)` : undefined
  }
  const isSttOverride = async (providerId: string, modelId: string) => {
    const saved = await favorites.getSttModel()
    return Boolean(saved && saved.providerId === providerId && saved.modelId === modelId)
  }
  if (action.type === 'favorites_home') {
    const [items, defaultModel, sttLabel] = await Promise.all([favorites.list(), service.getDefaultModel(), getSttLabel()])
    await editPanel(api, chatId, messageId, renderFavoritesPanel(catalog, items, defaultModel, action.page, Boolean(action.manage), undefined, sttLabel))
    await answerCallbackSafe(api, callbackQueryId)
    return true
  }
  if (action.type === 'model_quick_use') {
    const thread = await ctx.resolveThread(threadId)
    await service.selectModelForThread(thread, { providerID: action.providerId, id: action.modelId })
    const [items, defaultModel, sttLabel] = await Promise.all([favorites.list(), service.getDefaultModel(), getSttLabel()])
    await editPanel(api, chatId, messageId, renderFavoritesPanel(catalog, items, defaultModel, action.page, false, `${action.providerId}/${action.modelId}`, sttLabel))
    await answerCallbackSafe(api, callbackQueryId, `Включена модель ${action.name}`, false)
    return true
  }
  if (action.type === 'model_fav_toggle') {
    const [res, isStt] = await Promise.all([favorites.toggle({ providerId: action.providerId, modelId: action.modelId, name: action.name }), isSttOverride(action.providerId, action.modelId)])
    const panel = action.returnTo === 'added'
      ? modelAddedPanel(catalog, action.providerId, action.modelId, action.name, res.added, isStt)
      : renderModelDetail(catalog, action.providerId, action.modelId, action.name, service.canEditCustomConfig(), res.added, isStt)
    await editPanel(api, chatId, messageId, panel)
    await answerCallbackSafe(api, callbackQueryId, res.added ? 'Добавлено в /model' : 'Убрано из /model', false)
    return true
  }
  if (action.type === 'model_set_stt') {
    const wasOverride = await isSttOverride(action.providerId, action.modelId)
    await favorites.setSttModel(wasOverride ? null : { providerId: action.providerId, modelId: action.modelId, name: action.name })
    const isFav = await favorites.has(action.providerId, action.modelId)
    const panel = action.returnTo === 'added'
      ? modelAddedPanel(catalog, action.providerId, action.modelId, action.name, isFav, !wasOverride)
      : renderModelDetail(catalog, action.providerId, action.modelId, action.name, service.canEditCustomConfig(), isFav, !wasOverride)
    await editPanel(api, chatId, messageId, panel)
    await answerCallbackSafe(api, callbackQueryId, wasOverride ? `Голосовые сброшены на .env (${ctx.defaultSttModel ?? 'по умолчанию'})` : `Модель для голосовых: ${action.name}`, false)
    return true
  }
  if (action.type === 'model_fav_remove') {
    await favorites.remove(action.providerId, action.modelId)
    const [items, defaultModel, sttLabel] = await Promise.all([favorites.list(), service.getDefaultModel(), getSttLabel()])
    await editPanel(api, chatId, messageId, renderFavoritesPanel(catalog, items, defaultModel, action.page, items.length > 0, undefined, sttLabel))
    await answerCallbackSafe(api, callbackQueryId, 'Убрано из списка', false)
    return true
  }
  if (action.type === 'models_home') {
    const [providers, defaultModel, sttLabel] = await Promise.all([service.listProviders(), service.getDefaultModel(), getSttLabel()])
    await editPanel(api, chatId, messageId, renderModelsHome(catalog, providers, defaultModel, action.page, sttLabel))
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
    const [isFav, isStt] = await Promise.all([favorites.has(action.providerId, action.modelId), isSttOverride(action.providerId, action.modelId)])
    const panel = renderModelDetail(catalog, action.providerId, action.modelId, action.name, service.canEditCustomConfig(), isFav, isStt)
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
