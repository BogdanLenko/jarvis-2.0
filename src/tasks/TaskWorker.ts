import type { ITask, ITaskStore } from '@/storage/tasks'
import { computeNextRecurrence, decodeRecurrence, formatTaskTime } from '@/tasks/schedule-parser'
import type { ITelegramApi } from '@/telegram/api/types'
import type { IThread } from '@/threads/thread-types'

const DEFAULT_POLL_MS = 15_000

export type TTaskWorkerApi = Pick<ITelegramApi, 'sendRichMessage' | 'sendMessage'>

export interface ITaskWorkerOptions {
  store: ITaskStore
  api: TTaskWorkerApi
  chatId: number
  timezone: string
  ensureDaemonThread: () => Promise<IThread>
  onRunAgent?: (thread: IThread, prompt: string) => Promise<void>
  pollIntervalMs?: number
  onError?: (error: unknown) => void
  now?: () => Date
}

export function buildTaskButtons(taskId: number) {
  return {
    inline_keyboard: [
      [
        { text: '✅ Готово', callback_data: `tsk:done:${taskId}` },
        { text: '⏰ +1ч', callback_data: `tsk:snz:${taskId}:60` },
      ],
      [
        { text: '📅 Завтра', callback_data: `tsk:tmr:${taskId}` },
        { text: '🗑 Отменить', callback_data: `tsk:del:${taskId}` },
      ],
    ],
  }
}

export class TaskWorker {
  private readonly pollIntervalMs: number
  private readonly now: () => Date
  private timer: ReturnType<typeof setInterval> | null = null
  private ticking = false

  constructor(private readonly options: ITaskWorkerOptions) {
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_MS
    this.now = options.now ?? (() => new Date())
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => {
      void this.tick()
    }, this.pollIntervalMs)
  }

  stop(): void {
    if (!this.timer) return
    clearInterval(this.timer)
    this.timer = null
  }

  async tick(): Promise<number> {
    if (this.ticking) return 0
    this.ticking = true
    let fired = 0
    try {
      const current = this.now()
      const dueTasks = this.options.store.listDue(current.toISOString())
      if (dueTasks.length === 0) return 0
      const daemonThread = await this.options.ensureDaemonThread()
      for (const task of dueTasks) {
        await this.fireTask(task, daemonThread, current)
        fired += 1
      }
    } catch (error: unknown) {
      this.options.onError?.(error)
    } finally {
      this.ticking = false
    }
    return fired
  }

  private async fireTask(task: ITask, daemonThread: IThread, now: Date): Promise<void> {
    const eventKey = `task:${task.id}:${task.nextRunAt ?? 'once'}`
    if (!this.options.store.recordDelivery(eventKey, task.id, daemonThread.id, 'dispatched')) return
    const { mode, rrule } = decodeRecurrence(task.recurrenceRule)
    const nextRun = computeNextRecurrence(rrule, task.timezone || this.options.timezone, now)
    if (nextRun) {
      this.options.store.updateSchedule(task.id, nextRun)
    } else if (mode === 'agent') {
      this.options.store.setStatus(task.id, 'done')
    } else {
      this.options.store.updateSchedule(task.id, null)
    }

    const target = daemonThread.messageThreadId === null
      ? { chat_id: this.options.chatId }
      : { chat_id: this.options.chatId, message_thread_id: daemonThread.messageThreadId }

    if (mode === 'agent' && this.options.onRunAgent) {
      await this.options.onRunAgent(daemonThread, `[Плановая задача #${task.id}] ${task.title}`)
      return
    }
    const nextLabel = nextRun ? `\nСледующий запуск: ${formatTaskTime(nextRun, task.timezone || this.options.timezone)}` : ''
    const text = `⏰ **Напоминание #${task.id}**\n${task.title}${nextLabel}`
    const markup = buildTaskButtons(task.id)
    await this.options.api.sendRichMessage({ ...target, rich_message: { markdown: text }, reply_markup: markup })
      .catch(() => this.options.api.sendMessage({ ...target, text, reply_markup: markup }))
  }
}
