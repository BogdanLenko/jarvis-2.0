import type { IOpenCodeAttachment } from '@/opencode/client'
import type { ITelegramBotCommand } from '@/telegram/api/types'
import { authorizeUpdate } from '@/telegram/auth/authorize-update'
import type { IStoppedGeneration, IUpdate } from '@/telegram/auth/update-types'
import type { IIncomingMediaHandler } from '@/telegram/media'
import type { ITaskHandler } from '@/tasks'
import type { IApprovalHandler } from '@/telegram/approvals'
import type { IClarifyHandler } from '@/telegram/clarify'
import type { IContextCommandHandler } from '@/telegram/context'
import type { ISettingsHandler } from '@/telegram/settings'
import type { IWidgetQueryHandler } from '@/telegram/widgets'
import type { IThread } from '@/threads/thread-types'

interface IBotExtras {
  approvals?: IApprovalHandler
  tasks?: ITaskHandler
  clarify?: IClarifyHandler
  context?: IContextCommandHandler
}

interface IRouter {
  resolve(threadId: number | null): Promise<IThread>
  registerCreated(threadId: number, title: string, isImplicit: boolean): Promise<IThread>
  renameFromText(threadId: number, text: string): Promise<void>
  ensureSystemTopics(): Promise<{ inbox: IThread; daemon: IThread }>
}

interface IDelivery {
  send(threadId: number | null, text: string): Promise<void>
}

interface ITopicAgent {
  ownsStop(stop: IStoppedGeneration): boolean
  stopDraft(stop: IStoppedGeneration): boolean
  run(thread: IThread, text: string, attachments?: IOpenCodeAttachment[]): Promise<void>
}

export const BOT_COMMANDS: ITelegramBotCommand[] = [
  { command: 'start', description: 'Создать системные темы Inbox и Daemon' },
  { command: 'model', description: 'Быстрое переключение избранных моделей' },
  { command: 'model_settings', description: 'Настройки моделей, поиск и кастомные слаги' },
  { command: 'providers', description: 'Провайдеры, API-ключи и кастомные модели' },
  { command: 'tasks', description: 'Активные напоминания и крон-задачи' },
  { command: 'usage', description: 'Токены контекста и стоимость текущей темы' },
  { command: 'compact', description: 'Сжать историю текущей темы' },
  { command: 'new', description: 'Начать чистую сессию в текущей теме' },
  { command: 'cancel', description: 'Отменить текущую настройку' },
]

export class BotController {
  constructor(
    private readonly allowedUserId: number,
    private readonly router: IRouter,
    private readonly delivery: IDelivery,
    private readonly agent?: ITopicAgent,
    private readonly settings?: ISettingsHandler,
    private readonly media?: IIncomingMediaHandler,
    private readonly widgets?: IWidgetQueryHandler,
    private readonly extras?: IBotExtras,
  ) {}

  async handle(update: IUpdate): Promise<void> {
    if (!authorizeUpdate(update, this.allowedUserId, (stop) => this.agent?.ownsStop(stop) ?? false)) return
    if (update.stopped_message_generation) {
      this.agent?.stopDraft(update.stopped_message_generation)
      return
    }
    if (update.widget_query) {
      if (this.widgets) await this.widgets.handleWidgetQuery(update.widget_query)
      return
    }
    if (update.callback_query) {
      if (this.extras?.approvals && await this.extras.approvals.handleCallback(update.callback_query)) return
      if (this.extras?.clarify && await this.extras.clarify.handleCallback(update.callback_query)) return
      if (this.extras?.tasks && await this.extras.tasks.handleCallback(update.callback_query)) return
      if (this.settings && await this.settings.handleCallback(update.callback_query)) return
      await this.delivery.send(update.callback_query.message?.message_thread_id ?? null, 'Кнопки появятся на следующих этапах.')
      return
    }
    const message = update.message
    if (!message) return
    const threadId = message.message_thread_id ?? null
    if (message.forum_topic_created && threadId !== null) {
      await this.router.registerCreated(threadId, message.forum_topic_created.name, message.forum_topic_created.is_name_implicit === true)
      return
    }
    if (this.media?.hasMedia(message)) {
      const thread = await this.router.resolve(threadId)
      if (threadId !== null && message.caption) await this.router.renameFromText(threadId, message.caption)
      if (this.agent) {
        void this.media.handleMedia(thread, message, (activeThread, prompt, attachments) => {
          void this.agent?.run(activeThread, prompt, attachments)
        }).catch(async (error: unknown) => {
          const detail = error instanceof Error ? error.message : 'Не удалось обработать файл'
          await this.delivery.send(threadId, `⚠️ ${detail}`)
        })
      }
      return
    }
    if (!message.text) return
    if (message.text.trim() === '/start') {
      await this.router.ensureSystemTopics()
      const readyText = this.agent
        ? 'Темы Inbox и Daemon готовы. Пишите в любую тему или используйте /model, /model_settings, /providers и /tasks.'
        : 'Темы Inbox и Daemon готовы. Мост к OpenCode появится на этапе 2.'
      await this.delivery.send(threadId, readyText)
      return
    }
    const thread = await this.router.resolve(threadId)
    if (this.settings && await this.settings.handleMessage(thread, message)) return
    if (this.extras?.tasks && await this.extras.tasks.handleMessage(thread, message)) return
    if (this.extras?.context && await this.extras.context.handleMessage(thread, message)) return
    if (threadId !== null) await this.router.renameFromText(threadId, message.text)
    if (this.agent) {
      await this.extras?.tasks?.syncWorkspaceSnapshot(thread.workspacePath)
      // Do not await long agent runs here so pollUpdates stays free to receive Stop events.
      void this.agent.run(thread, message.text)
      return
    }
    await this.delivery.send(threadId, 'Сообщение принято. Обработка OpenCode будет подключена на этапе 2; запрос не выполнен.')
  }
}
