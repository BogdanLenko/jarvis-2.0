import { describe, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openStorage } from '@/storage/open-storage'
import {
  TaskController,
  TaskWorker,
  computeInitialNextRun,
  computeNextRecurrence,
  parseTaskActionJson,
} from '@/tasks'
import type { ITelegramMessage } from '@/telegram/api/types'

const MIGRATION_PATH = resolve(import.meta.dir, '../../migrations/001_initial.sql')

function setupDb(dir: string) {
  const dbPath = join(dir, 'test.db')
  const seed = new Database(dbPath, { create: true, readwrite: true, strict: true })
  seed.exec(readFileSync(MIGRATION_PATH, 'utf8'))
  seed.close()
  return openStorage(dbPath)
}

function makeFakeApi() {
  const sent: Array<{ text?: string; rich_message?: { markdown?: string }; message_thread_id?: number; reply_markup?: unknown }> = []
  const edits: Array<{ message_id: number; text?: string }> = []
  const answers: Array<{ callback_query_id: string }> = []
  let msgId = 200
  return {
    sent, edits, answers,
    api: {
      sendRichMessage: async (params: { rich_message: { markdown?: string }; message_thread_id?: number; reply_markup?: unknown }): Promise<ITelegramMessage> => {
        sent.push(params)
        return { message_id: ++msgId, date: 0, chat: { id: 77, type: 'private' } }
      },
      sendMessage: async (params: { text: string; message_thread_id?: number; reply_markup?: unknown }): Promise<ITelegramMessage> => {
        sent.push(params)
        return { message_id: ++msgId, date: 0, chat: { id: 77, type: 'private' } }
      },
      editMessageText: async (params: { message_id: number; text?: string }) => { edits.push(params); return true as const },
      answerCallbackQuery: async (params: { callback_query_id: string }) => { answers.push(params); return true as const },
    },
  }
}

describe('schedule-parser', () => {
  test('computes timezone-aware daily, weekdays, weekly, relative, and interval schedules', () => {
    // 2026-12-27 is Sunday, 08:30 UTC = 09:30 Europe/Berlin (CET, UTC+1)
    const now = new Date('2026-12-27T08:30:00.000Z')
    expect(computeInitialNextRun('in 30m', undefined, 'Europe/Berlin', now)).toBe('2026-12-27T09:00:00.000Z')
    // 10:00 Berlin today is 09:00 UTC
    expect(computeNextRecurrence('daily@10:00', 'Europe/Berlin', now)).toBe('2026-12-27T09:00:00.000Z')
    // Next weekday (Monday 2026-12-28) at 09:00 Berlin = 08:00 UTC
    expect(computeNextRecurrence('weekdays@09:00', 'Europe/Berlin', now)).toBe('2026-12-28T08:00:00.000Z')
    // Next Wednesday 2026-12-30 at 18:00 Berlin = 17:00 UTC
    expect(computeNextRecurrence('weekly@wed,fri@18:00', 'Europe/Berlin', now)).toBe('2026-12-30T17:00:00.000Z')
    expect(computeNextRecurrence('interval:60m', 'Europe/Berlin', now)).toBe('2026-12-27T09:30:00.000Z')
    expect(parseTaskActionJson('{"action":"create","mode":"agent","title":"Сводка","rrule":"daily@10:00"}')).toEqual({
      action: 'create', mode: 'agent', title: 'Сводка', rrule: 'daily@10:00',
    })
  })
})

describe('TaskController and TaskWorker', () => {
  test('creates reminder & recurring agent tasks via tg-task, syncs snapshot, fires into Daemon idempotently', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-tasks-'))
    const workspace = join(dir, 'ws')
    const { database, threads, tasks } = setupDb(dir)
    try {
      const daemonThread = await threads.insert({
        botId: 55, chatId: 77, messageThreadId: 900, kind: 'daemon', title: 'Daemon',
        profile: 'daemon', workspacePath: workspace, opencodeSessionId: null, shouldRename: false,
      })
      const { api, sent, edits } = makeFakeApi()
      const controller = new TaskController({
        store: tasks, api, chatId: 77, timezone: 'Europe/Berlin', resolveThread: async () => daemonThread,
      })

      await controller.handleAgentTaskBlock({
        threadId: 900, workspacePath: workspace,
        rawSpec: JSON.stringify({ action: 'create', mode: 'agent', title: 'Сделай утреннюю сводку', runAt: '2026-12-27T09:00:00.000Z', rrule: 'daily@10:00' }),
      })
      await controller.handleAgentTaskBlock({
        threadId: 900, workspacePath: workspace,
        rawSpec: JSON.stringify({ action: 'create', mode: 'reminder', title: 'Позвонить врачу', runAt: '2026-12-27T09:00:00.000Z' }),
      })

      const snapshot = JSON.parse(readFileSync(join(workspace, 'tasks', 'list.json'), 'utf8')) as { tasks: Array<{ id: number; mode: string }> }
      expect(snapshot.tasks).toHaveLength(2)
      expect(snapshot.tasks.map((item) => item.mode)).toEqual(['agent', 'reminder'])

      // /tasks renders both open tasks
      const handledList = await controller.handleMessage(daemonThread, {
        message_id: 1, chat: { id: 77, type: 'private' }, message_thread_id: 900, text: '/tasks',
      })
      expect(handledList).toBe(true)
      expect(sent.at(-1)?.rich_message?.markdown).toContain('Открытые задачи (2)')

      // Worker fires both tasks at 09:01 UTC
      const agentPrompts: string[] = []
      const nowTime = new Date('2026-12-27T09:01:00.000Z')
      const worker = new TaskWorker({
        store: tasks, api, chatId: 77, timezone: 'Europe/Berlin',
        ensureDaemonThread: async () => daemonThread,
        onRunAgent: async (_thread, prompt) => { agentPrompts.push(prompt) },
        now: () => nowTime,
      })

      const firstTick = await worker.tick()
      expect(firstTick).toBe(2)
      expect(agentPrompts).toEqual(['[Плановая задача #1] Сделай утреннюю сводку'])
      // Recurring agent task advanced to next day 10:00 Berlin (09:00 UTC on 2026-12-28)
      expect(tasks.getById(1)?.nextRunAt).toBe('2026-12-28T09:00:00.000Z')
      expect(tasks.getById(1)?.status).toBe('open')
      // One-shot reminder cleared next_run_at and sent card into Daemon
      expect(tasks.getById(2)?.nextRunAt).toBeNull()
      expect(sent.at(-1)?.rich_message?.markdown).toContain('Позвонить врачу')
      expect(sent.at(-1)?.message_thread_id).toBe(900)

      // Re-tick at same timestamp does not re-fire
      expect(await worker.tick()).toBe(0)
      expect(agentPrompts).toHaveLength(1)

      // Inline Done button marks reminder completed
      await controller.handleCallback({
        id: 'cb-done', from: { id: 77, is_bot: false }, data: 'tsk:done:2',
        message: { message_id: 204, chat: { id: 77, type: 'private' }, message_thread_id: 900 },
      })
      expect(tasks.getById(2)?.status).toBe('done')
      expect(edits[0]?.text).toContain('Выполнено #2')
    } finally {
      database.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
