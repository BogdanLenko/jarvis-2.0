import type { ISessionContextService } from '@/opencode/context'
import type { IMessage } from '@/telegram/auth/update-types'
import { formatTokens, formatUsageMessage } from '@/telegram/context/format-usage'
import type { IDelivery } from '@/telegram/delivery/delivery-types'
import type { IThread } from '@/threads/thread-types'

export interface IContextCommandHandler {
  handleMessage(thread: IThread, message: IMessage): Promise<boolean>
}

export interface IContextCommandsControllerDeps {
  contextService: ISessionContextService
  delivery: IDelivery
  enqueueAction: (thread: IThread, action: (signal: AbortSignal) => Promise<void>) => Promise<void>
  onError?: (error: unknown) => void
}

function extractCommandName(text: string): string | null {
  if (!text.startsWith('/')) return null
  const head = text.split(/\s/, 1)[0] ?? ''
  const atIndex = head.indexOf('@')
  return (atIndex === -1 ? head : head.slice(0, atIndex)).toLowerCase()
}

export class ContextCommandsController implements IContextCommandHandler {
  constructor(private readonly deps: IContextCommandsControllerDeps) {}

  async handleMessage(thread: IThread, message: IMessage): Promise<boolean> {
    const text = message.text?.trim()
    if (!text) return false
    const command = extractCommandName(text)
    if (command === '/usage') {
      await this.handleUsage(thread)
      return true
    }
    if (command === '/compact') {
      await this.handleCompact(thread)
      return true
    }
    if (command === '/new') {
      await this.handleNew(thread)
      return true
    }
    return false
  }

  private async handleUsage(thread: IThread): Promise<void> {
    try {
      const snapshot = await this.deps.contextService.getUsage(thread)
      await this.deps.delivery.send(
        thread.messageThreadId,
        formatUsageMessage(snapshot, this.deps.contextService.configuredMaxTokens),
      )
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : 'Не удалось получить статистику контекста.'
      this.deps.onError?.(error)
      await this.deps.delivery.send(thread.messageThreadId, `⚠️ ${detail}`)
    }
  }

  private async handleCompact(thread: IThread): Promise<void> {
    if (!thread.opencodeSessionId) {
      await this.deps.delivery.send(thread.messageThreadId, 'В этой теме ещё нет активной сессии — сжимать нечего.')
      return
    }
    await this.deps.delivery.send(thread.messageThreadId, '🗜 Сжимаю контекст текущей темы...')
    void this.deps.enqueueAction(thread, async (signal) => {
      const result = await this.deps.contextService.compactThread(thread, { signal, force: true })
      if (result.reason === 'compacted') {
        await this.deps.delivery.send(
          thread.messageThreadId,
          `🗜 История темы сжата (было ~${formatTokens(result.beforeTokens)} токенов).`,
        )
        return
      }
      if (result.reason === 'already_compacted') {
        await this.deps.delivery.send(thread.messageThreadId, 'История темы уже только что сжата.')
        return
      }
      if (result.reason === 'empty' || result.reason === 'no_session') {
        await this.deps.delivery.send(thread.messageThreadId, 'В этой теме ещё нет сообщений для сжатия.')
        return
      }
      const detail = result.errorMessage ? `: ${result.errorMessage}` : '.'
      await this.deps.delivery.send(thread.messageThreadId, `⚠️ Не удалось сжать контекст${detail}`)
    }).catch((error: unknown) => {
      this.deps.onError?.(error)
    })
  }

  private async handleNew(thread: IThread): Promise<void> {
    void this.deps.enqueueAction(thread, async () => {
      const hadSession = await this.deps.contextService.resetThreadSession(thread)
      const text = hadSession
        ? '✨ Контекст темы сброшен — следующее сообщение начнёт чистую сессию (файлы в workspace сохранены).'
        : 'В этой теме уже чистая сессия — можно писать.'
      await this.deps.delivery.send(thread.messageThreadId, text)
    }).catch((error: unknown) => {
      this.deps.onError?.(error)
    })
  }
}
