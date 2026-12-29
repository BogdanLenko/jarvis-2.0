import { FavoriteModelsStore, type IFavoriteModelsStore } from '@/opencode/providers'
import type { ICallbackQuery, IMessage } from '@/telegram/auth/update-types'
import { CallbackCatalog } from '@/telegram/settings/CallbackCatalog'
import { handleModelAction, handleProviderAction, type IActionContext } from '@/telegram/settings/actions'
import type { ISettingsControllerDeps, ISettingsHandler } from '@/telegram/settings/settings-types'
import { answerCallbackSafe, renderFavoritesPanel, renderModelList, renderModelsHome, renderProvidersHome, sendPanel } from '@/telegram/settings/views'
import { formatWizardKey, runWizardStep, WizardSessionStore } from '@/telegram/settings/wizard'
import type { IThread } from '@/threads/thread-types'

function extractCommand(text: string): { command: string; argument: string } | null {
  if (!text.startsWith('/')) return null
  const spaceIndex = text.search(/\s/)
  const head = spaceIndex === -1 ? text : text.slice(0, spaceIndex)
  const atIndex = head.indexOf('@')
  const command = (atIndex === -1 ? head : head.slice(0, atIndex)).toLowerCase()
  const argument = spaceIndex === -1 ? '' : text.slice(spaceIndex + 1).trim()
  return { command, argument }
}

export class SettingsController implements ISettingsHandler {
  private readonly catalog = new CallbackCatalog()
  private readonly wizards: WizardSessionStore
  private readonly favorites: IFavoriteModelsStore

  constructor(private readonly deps: ISettingsControllerDeps) {
    this.wizards = new WizardSessionStore(deps.wizardTtlMs, deps.now)
    this.favorites = deps.favorites ?? new FavoriteModelsStore()
  }

  async handleMessage(thread: IThread, message: IMessage): Promise<boolean> {
    const text = message.text?.trim()
    if (!text) return false
    const key = formatWizardKey(this.deps.chatId, thread.messageThreadId)
    const parsed = extractCommand(text)

    if (parsed?.command === '/cancel') {
      const hadWizard = this.wizards.clear(key)
      await sendPanel(this.deps.api, this.deps.chatId, thread.messageThreadId, {
        text: hadWizard ? 'Настройка отменена.' : 'Активных настроек сейчас нет.',
        markup: { inline_keyboard: [] },
      })
      return true
    }
    if (parsed?.command === '/model') {
      this.wizards.clear(key)
      const [items, defaultModel, savedStt] = await Promise.all([this.favorites.list(), this.deps.service.getDefaultModel(), this.favorites.getSttModel()])
      const sttLabel = savedStt ? `${savedStt.modelId} (Telegram)` : this.deps.defaultSttModel ? `${this.deps.defaultSttModel} (из .env)` : undefined
      await sendPanel(this.deps.api, this.deps.chatId, thread.messageThreadId, renderFavoritesPanel(this.catalog, items, defaultModel, 0, false, undefined, sttLabel))
      return true
    }
    if (parsed?.command === '/model_settings' || parsed?.command === '/models') {
      this.wizards.clear(key)
      await this.sendModelsPanel(thread.messageThreadId, parsed.argument)
      return true
    }
    if (parsed?.command === '/providers') {
      this.wizards.clear(key)
      const [integrations, providers] = await Promise.all([this.deps.service.listIntegrations(), this.deps.service.listProviders()])
      await sendPanel(this.deps.api, this.deps.chatId, thread.messageThreadId, renderProvidersHome(this.catalog, integrations, providers, 0))
      return true
    }

    const active = this.wizards.get(key)
    if (!active) return false
    try {
      await runWizardStep({
        api: this.deps.api,
        service: this.deps.service,
        catalog: this.catalog,
        wizards: this.wizards,
        key,
        chatId: this.deps.chatId,
        threadId: thread.messageThreadId,
        messageId: message.message_id,
        text,
        state: active,
      })
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Ошибка при сохранении настройки'
      await sendPanel(this.deps.api, this.deps.chatId, thread.messageThreadId, {
        text: `⚠️ ${msg}\nПовторите ввод или отправьте /cancel.`,
        markup: { inline_keyboard: [] },
      })
    }
    return true
  }

  async handleCallback(query: ICallbackQuery): Promise<boolean> {
    if (!this.catalog.isSettingsCallback(query.data)) return false
    const action = this.catalog.resolve(query.data)
    if (!action) {
      await answerCallbackSafe(this.deps.api, query.id, 'Меню устарело — откройте /model, /model_settings или /providers заново.', true)
      return true
    }
    const messageId = query.message?.message_id
    if (!messageId) {
      await answerCallbackSafe(this.deps.api, query.id, 'Сообщение меню недоступно.', true)
      return true
    }
    const threadId = query.message?.message_thread_id ?? null
    if (action.type !== 'wizard_cancel') {
      this.wizards.clear(formatWizardKey(this.deps.chatId, threadId))
    }
    const ctx: IActionContext = {
      api: this.deps.api, service: this.deps.service, favorites: this.favorites, defaultSttModel: this.deps.defaultSttModel,
      catalog: this.catalog, chatId: this.deps.chatId, threadId, messageId, callbackQueryId: query.id, resolveThread: this.deps.resolveThread,
    }
    try {
      if (await handleModelAction(ctx, action)) return true
      if (await handleProviderAction(ctx, this.wizards, action)) return true
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Ошибка выполнения'
      await answerCallbackSafe(this.deps.api, query.id, msg, true)
    }
    return true
  }

  private async sendModelsPanel(threadId: number | null, query: string): Promise<void> {
    if (query) {
      const models = await this.deps.service.listModels({ query })
      await sendPanel(
        this.deps.api,
        this.deps.chatId,
        threadId,
        renderModelList(this.catalog, `Поиск: ${query}`, models, 0, { type: 'models_home', page: 0 }, (page) => ({
          type: 'models_search',
          query,
          page,
        })),
      )
      return
    }
    const [providers, defaultModel, savedStt] = await Promise.all([this.deps.service.listProviders(), this.deps.service.getDefaultModel(), this.favorites.getSttModel()])
    const sttLabel = savedStt ? `${savedStt.modelId} (Telegram)` : this.deps.defaultSttModel ? `${this.deps.defaultSttModel} (из .env)` : undefined
    await sendPanel(this.deps.api, this.deps.chatId, threadId, renderModelsHome(this.catalog, providers, defaultModel, 0, sttLabel))
  }
}
