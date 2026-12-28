import { describe, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openStorage } from '@/storage/open-storage'
import { ApprovalController } from '@/telegram/approvals'
import type { ITelegramMessage } from '@/telegram/api/types'

const MIGRATION_PATH = resolve(import.meta.dir, '../../../migrations/001_initial.sql')

function setupDb(dir: string) {
  const dbPath = join(dir, 'test.db')
  const seed = new Database(dbPath, { create: true, readwrite: true, strict: true })
  seed.exec(readFileSync(MIGRATION_PATH, 'utf8'))
  seed.close()
  return openStorage(dbPath)
}

function makeFakeApi() {
  const sent: Array<{ rich_message?: { markdown?: string }; text?: string; reply_markup?: { inline_keyboard: Array<Array<{ text: string; callback_data?: string }>> } }> = []
  const edits: Array<{ message_id: number; text?: string }> = []
  const answers: Array<{ callback_query_id: string; text?: string }> = []
  let msgId = 100
  return {
    sent, edits, answers,
    api: {
      sendRichMessage: async (params: { rich_message: { markdown?: string }; reply_markup?: { inline_keyboard: Array<Array<{ text: string; callback_data?: string }>> } }): Promise<ITelegramMessage> => {
        sent.push(params)
        return { message_id: ++msgId, date: 0, chat: { id: 77, type: 'private' } }
      },
      sendMessage: async (params: { text: string; reply_markup?: { inline_keyboard: Array<Array<{ text: string; callback_data?: string }>> } }): Promise<ITelegramMessage> => {
        sent.push(params)
        return { message_id: ++msgId, date: 0, chat: { id: 77, type: 'private' } }
      },
      editMessageText: async (params: { message_id: number; text?: string }) => {
        edits.push(params)
        return true as const
      },
      answerCallbackQuery: async (params: { callback_query_id: string; text?: string }) => {
        answers.push(params)
        return true as const
      },
    },
  }
}

describe('ApprovalController', () => {
  test('persists permission.asked, approves once on tap, and ignores duplicate taps', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-apr-'))
    const { database, threads, approvals } = setupDb(dir)
    try {
      const thread = await threads.insert({
        botId: 55, chatId: 77, messageThreadId: 10, kind: 'dynamic', title: 'Calc',
        profile: 'dynamic', workspacePath: join(dir, 'ws'), opencodeSessionId: 'sess-1', shouldRename: false,
      })
      const replies: Array<{ sessionID: string; requestID: string; decision: string; message?: string }> = []
      const { api, sent, edits, answers } = makeFakeApi()
      const controller = new ApprovalController({
        api, store: approvals, chatId: 77, ttlMs: 10_000,
        client: { permission: { reply: async (input) => { replies.push(input) } } },
      })

      await controller.onPermissionAsked({
        requestId: 'perm-1', sessionId: 'sess-1', action: 'bash', resources: ['rm -rf build/'], message: 'Clean build dir',
      }, thread)

      expect(sent).toHaveLength(1)
      const buttons = sent[0]?.reply_markup?.inline_keyboard[0] ?? []
      expect(buttons.map((btn) => btn.callback_data)).toEqual(['apr:once:1', 'apr:reject:1'])

      const handledFirst = await controller.handleCallback({
        id: 'cb-1', from: { id: 77, is_bot: false }, data: 'apr:once:1',
        message: { message_id: 101, chat: { id: 77, type: 'private' }, message_thread_id: 10 },
      })
      expect(handledFirst).toBe(true)
      expect(replies).toEqual([{ sessionID: 'sess-1', requestID: 'perm-1', decision: 'once' }])
      expect(approvals.getById(1)?.status).toBe('approved')
      expect(edits[0]?.text).toContain('Разрешено один раз')

      // Duplicate tap must be ignored safely
      await controller.handleCallback({
        id: 'cb-2', from: { id: 77, is_bot: false }, data: 'apr:reject:1',
        message: { message_id: 101, chat: { id: 77, type: 'private' }, message_thread_id: 10 },
      })
      expect(replies).toHaveLength(1)
      expect(answers).toHaveLength(2)
      expect(await controller.handleCallback({ id: 'cb-other', from: { id: 77, is_bot: false }, data: 'cfg:1' })).toBe(false)
      controller.dispose()
    } finally {
      database.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('auto-rejects and marks expired after TTL timeout', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-apr-ttl-'))
    const { database, threads, approvals } = setupDb(dir)
    try {
      const thread = await threads.insert({
        botId: 55, chatId: 77, messageThreadId: 12, kind: 'dynamic', title: 'Calc',
        profile: 'dynamic', workspacePath: join(dir, 'ws'), opencodeSessionId: 'sess-2', shouldRename: false,
      })
      const replies: Array<{ decision: string; message?: string }> = []
      const { api, edits } = makeFakeApi()
      const controller = new ApprovalController({
        api, store: approvals, chatId: 77, ttlMs: 25,
        client: { permission: { reply: async (input) => { replies.push(input) } } },
      })

      await controller.onPermissionAsked({
        requestId: 'perm-ttl', sessionId: 'sess-2', action: 'edit', resources: ['/etc/hosts'],
      }, thread)
      await new Promise((resolve) => setTimeout(resolve, 60))

      expect(approvals.getById(1)?.status).toBe('expired')
      expect(replies).toHaveLength(1)
      expect(replies[0]?.decision).toBe('reject')
      expect(edits[0]?.text).toContain('Истекло время')
      controller.dispose()
    } finally {
      database.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
