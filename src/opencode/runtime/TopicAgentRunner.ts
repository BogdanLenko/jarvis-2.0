import type { IHubDeepLinkTarget } from '@/hub/sync/hub-event-bus'
import type { IOpenCodeAttachment, IOpenCodeBridge } from '@/opencode/client/opencode-types'
import type { ISessionContextService } from '@/opencode/context'
import { ThreadQueue } from '@/opencode/runtime/ThreadQueue'
import type { IStoppedGeneration } from '@/telegram/auth/update-types'
import { formatAutoCompactNotice } from '@/telegram/context/format-usage'
import type { IDelivery } from '@/telegram/delivery/delivery-types'
import { createDraftSession } from '@/telegram/streaming/create-draft-session'
import type { DraftRegistry } from '@/telegram/streaming/DraftRegistry'
import type { IDraftApi } from '@/telegram/streaming/streaming-types'
import type { IThread } from '@/threads/thread-types'

export interface ITopicAgentRunnerDeps {
  bridge: IOpenCodeBridge
  registry: DraftRegistry
  draftApi: IDraftApi
  delivery: IDelivery
  heartbeatMs?: number
  onError?: (error: unknown) => void
  getRecentHubTargets?: (sinceTs: number) => IHubDeepLinkTarget[]
  contextService?: ISessionContextService
}

export class TopicAgentRunner {
  private readonly queue: ThreadQueue

  constructor(private readonly deps: ITopicAgentRunnerDeps) {
    this.queue = new ThreadQueue(deps.onError)
  }

  ownsStop(stop: IStoppedGeneration): boolean {
    return this.deps.registry.owns(stop)
  }

  stopDraft(stop: IStoppedGeneration): boolean {
    return this.deps.registry.stop(stop)
  }

  enqueueAction(thread: IThread, action: (signal: AbortSignal) => Promise<void>): Promise<void> {
    return this.queue.enqueue(`thread:${thread.id}`, action)
  }

  run(thread: IThread, text: string, attachments?: IOpenCodeAttachment[]): Promise<void> {
    return this.queue.enqueue(`thread:${thread.id}`, async (shutdownSignal) => {
      const draft = createDraftSession(this.deps.draftApi, this.deps.delivery, this.deps.registry, {
        chatId: thread.chatId,
        threadId: thread.messageThreadId,
        workspacePath: thread.workspacePath,
        heartbeatMs: this.deps.heartbeatMs,
      })
      const runController = new AbortController()
      const abortRun = () => { runController.abort() }
      draft.signal.addEventListener('abort', abortRun, { once: true })
      shutdownSignal.addEventListener('abort', abortRun, { once: true })

      const turnStartedAt = Date.now() - 250
      draft.start('Думаю...')
      try {
        if (this.deps.contextService && thread.opencodeSessionId) {
          await this.deps.contextService.maybeAutoCompact(thread, runController.signal, () => {
            draft.updateThinking('Сжимаю контекст сессии...')
          })
        }
        const result = await this.deps.bridge.runPrompt({
          thread,
          text,
          attachments,
          signal: runController.signal,
          onThinking: (status) => { draft.updateThinking(status) },
          onText: (markdown) => { draft.updateText(markdown) },
        })
        if (runController.signal.aborted || result.status === 'interrupted') {
          draft.dispose()
          return
        }
        if (result.status === 'failed') {
          await draft.fail(result.errorMessage ? `Ошибка OpenCode: ${result.errorMessage}` : 'Не удалось выполнить запрос.')
          return
        }
        const hubTargets = this.deps.getRecentHubTargets?.(turnStartedAt)
        await draft.finish(result.text || 'Готово.', hubTargets?.length ? { hubTargets } : undefined)
        if (this.deps.contextService && !runController.signal.aborted && !shutdownSignal.aborted) {
          const compact = await this.deps.contextService.maybeAutoCompact(thread, shutdownSignal)
          if (compact.compacted) {
            await this.deps.delivery.send(thread.messageThreadId, formatAutoCompactNotice(compact)).catch(() => undefined)
          }
        }
      } catch (error: unknown) {
        if (runController.signal.aborted) {
          draft.dispose()
          return
        }
        const detail = error instanceof Error ? error.message : 'Неизвестная ошибка'
        await draft.fail(`Ошибка выполнения: ${detail}`)
      } finally {
        draft.signal.removeEventListener('abort', abortRun)
        shutdownSignal.removeEventListener('abort', abortRun)
        draft.dispose()
      }
    })
  }

  drain(): Promise<void> {
    return this.queue.drain()
  }

  abortAndDrain(): Promise<void> {
    return this.queue.abortAndDrain()
  }
}
