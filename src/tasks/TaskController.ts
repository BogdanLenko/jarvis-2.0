import { randomBytes } from 'node:crypto'
import { chmod, lstat, mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ITaskStore } from '@/storage/tasks'
import {
  computeInitialNextRun, decodeRecurrence, encodeRecurrence, formatTaskTime, parseTaskActionJson,
} from '@/tasks/schedule-parser'
import { buildTaskButtons } from '@/tasks/TaskWorker'
import type { ITelegramApi } from '@/telegram/api/types'
import type { ICallbackQuery, IMessage } from '@/telegram/auth/update-types'
import type { IThread } from '@/threads/thread-types'

const MINUTE_MS = 60_000
const DAY_MS = 86_400_000
const MAX_LIST_BUTTONS = 8
const TASK_CALLBACK_RE = /^tsk:(done|snz|tmr|del):(\d+)(?::(\d+))?$/

export type TTaskControllerApi = Pick<ITelegramApi, 'sendRichMessage' | 'sendMessage' | 'editMessageText' | 'answerCallbackQuery'>
export interface ITaskHandler {
  handleMessage(thread: IThread, message: IMessage): Promise<boolean>
  handleCallback(query: ICallbackQuery): Promise<boolean>
  handleAgentTaskBlock(input: { threadId: number | null; workspacePath: string; rawSpec: string }): Promise<void>
  syncWorkspaceSnapshot(workspacePath: string): Promise<void>
}
export interface ITaskControllerOptions {
  store: ITaskStore; api: TTaskControllerApi; chatId: number; timezone: string
  resolveThread: (threadId: number | null) => Promise<IThread>; onError?: (error: unknown) => void
}

async function isSymlink(target: string): Promise<boolean> {
  try { return (await lstat(target)).isSymbolicLink() } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return false
    return true
  }
}

async function writeSnapshotFile(workspacePath: string, payload: unknown): Promise<void> {
  const dir = join(workspacePath, 'tasks')
  const filePath = join(dir, 'list.json')
  if (await isSymlink(dir)) return
  await mkdir(dir, { recursive: true, mode: 0o700 })
  if (await isSymlink(filePath)) return
  const tmpPath = `${filePath}.${randomBytes(2).toString('hex')}.tmp`
  await writeFile(tmpPath, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 })
  await chmod(tmpPath, 0o600)
  await rename(tmpPath, filePath)
}

export class TaskController implements ITaskHandler {
  constructor(private readonly options: ITaskControllerOptions) {}

  async syncWorkspaceSnapshot(workspacePath: string): Promise<void> {
    try {
      const openTasks = this.options.store.listOpen().map((task) => {
        const { mode, rrule } = decodeRecurrence(task.recurrenceRule)
        return {
          id: task.id, title: task.title, mode, schedule: rrule ?? 'once',
          nextRunAt: task.nextRunAt, nextRunLocal: formatTaskTime(task.nextRunAt, task.timezone || this.options.timezone),
          timezone: task.timezone, status: task.status,
        }
      })
      await writeSnapshotFile(workspacePath, { updatedAt: new Date().toISOString(), timezone: this.options.timezone, tasks: openTasks })
    } catch (error: unknown) {
      this.options.onError?.(error)
    }
  }

  private target(threadId: number | null) {
    return threadId === null ? { chat_id: this.options.chatId } : { chat_id: this.options.chatId, message_thread_id: threadId }
  }

  async handleMessage(thread: IThread, message: IMessage): Promise<boolean> {
    const text = message.text?.trim() ?? ''
    if (text !== '/tasks' && !text.startsWith('/tasks ')) return false
    const tasks = this.options.store.listOpen()
    if (tasks.length === 0) {
      await this.options.api.sendMessage({ ...this.target(thread.messageThreadId), text: 'Открытых задач и напоминаний нет.' })
      return true
    }
    const lines = tasks.map((task) => {
      const { mode, rrule } = decodeRecurrence(task.recurrenceRule)
      const icon = mode === 'agent' ? '🤖' : '⏰'
      const when = formatTaskTime(task.nextRunAt, task.timezone || this.options.timezone)
      return `${icon} **#${task.id}** — ${task.title} (${when}${rrule ? `, \`${rrule}\`` : ''})`
    })
    const buttons = tasks.slice(0, MAX_LIST_BUTTONS).map((task) => [
      { text: `✅ #${task.id}`, callback_data: `tsk:done:${task.id}` },
      { text: `⏰ +1ч #${task.id}`, callback_data: `tsk:snz:${task.id}:60` },
      { text: `🗑 #${task.id}`, callback_data: `tsk:del:${task.id}` },
    ])
    const body = `📋 **Открытые задачи (${tasks.length})**\n\n${lines.join('\n')}`
    await this.options.api.sendRichMessage({ ...this.target(thread.messageThreadId), rich_message: { markdown: body }, reply_markup: { inline_keyboard: buttons } })
      .catch(() => this.options.api.sendMessage({ ...this.target(thread.messageThreadId), text: body, reply_markup: { inline_keyboard: buttons } }))
    return true
  }

  async handleCallback(query: ICallbackQuery): Promise<boolean> {
    if (!query.data?.startsWith('tsk:')) return false
    const match = query.data.match(TASK_CALLBACK_RE)
    if (!match) {
      await this.options.api.answerCallbackQuery({ callback_query_id: query.id, text: 'Некорректная кнопка', show_alert: true }).catch(() => {})
      return true
    }
    const op = match[1]; const taskId = Number(match[2]); const mins = match[3] ? Number(match[3]) : 60
    const task = this.options.store.getById(taskId)
    if (!task) { await this.options.api.answerCallbackQuery({ callback_query_id: query.id, text: 'Задача не найдена' }).catch(() => {}); return true }
    let summary = ''
    if (op === 'done') { this.options.store.setStatus(taskId, 'done'); summary = `✅ Выполнено #${taskId}: ${task.title}` }
    else if (op === 'del') { this.options.store.setStatus(taskId, 'cancelled'); summary = `🗑 Отменено #${taskId}: ${task.title}` }
    else {
      const nextIso = new Date(Date.now() + (op === 'tmr' ? DAY_MS : Math.min(10_080, Math.max(1, mins)) * MINUTE_MS)).toISOString()
      this.options.store.updateSchedule(taskId, nextIso, nextIso)
      summary = `⏰ Отложено #${taskId} до ${formatTaskTime(nextIso, task.timezone || this.options.timezone)}`
    }
    if (query.message) {
      await this.options.api.editMessageText({ chat_id: query.message.chat.id, message_id: query.message.message_id, text: summary, reply_markup: { inline_keyboard: [] } }).catch(() => {})
    }
    await this.options.api.answerCallbackQuery({ callback_query_id: query.id, text: 'Готово' }).catch(() => {})
    return true
  }

  private async sendRich(threadId: number | null, text: string, reply_markup?: { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> }): Promise<void> {
    const tgt = this.target(threadId)
    await this.options.api.sendRichMessage({ ...tgt, rich_message: { markdown: text }, ...(reply_markup ? { reply_markup } : {}) })
      .catch(() => this.options.api.sendMessage({ ...tgt, text, ...(reply_markup ? { reply_markup } : {}) }))
  }

  async handleAgentTaskBlock(input: { threadId: number | null; workspacePath: string; rawSpec: string }): Promise<void> {
    const action = parseTaskActionJson(input.rawSpec)
    if (!action) return
    const thread = await this.options.resolveThread(input.threadId)
    if (action.action === 'create') {
      const nextRunAt = computeInitialNextRun(action.runAt, action.rrule, this.options.timezone)
      const task = this.options.store.create({ threadId: thread.id, title: action.title, timezone: this.options.timezone, dueAtUtc: nextRunAt, recurrenceRule: encodeRecurrence(action.mode, action.rrule), nextRunAt })
      const text = `${action.mode === 'agent' ? '🤖 Автозадача создана' : '⏰ Напоминание создано'} **#${task.id}**\n${task.title}\nЗапуск: ${formatTaskTime(task.nextRunAt, this.options.timezone)}${action.rrule ? ` (\`${action.rrule}\`)` : ''}`
      await this.sendRich(input.threadId, text, buildTaskButtons(task.id))
    } else if (action.action === 'complete') {
      this.options.store.setStatus(action.id, 'done')
      await this.options.api.sendMessage({ ...this.target(input.threadId), text: `✅ Задача #${action.id} отмечена выполненной.` })
    } else if (action.action === 'cancel') {
      this.options.store.setStatus(action.id, 'cancelled')
      await this.options.api.sendMessage({ ...this.target(input.threadId), text: `🗑 Задача #${action.id} отменена.` })
    } else if (action.action === 'snooze') {
      const nextIso = new Date(Date.now() + action.minutes * MINUTE_MS).toISOString()
      this.options.store.updateSchedule(action.id, nextIso, nextIso)
      await this.options.api.sendMessage({ ...this.target(input.threadId), text: `⏰ Задача #${action.id} перенесена на ${formatTaskTime(nextIso, this.options.timezone)}.` })
    }
    await this.syncWorkspaceSnapshot(input.workspacePath)
  }
}
