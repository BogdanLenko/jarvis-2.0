import { describe, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { ITelegramApi, ITelegramUser } from '@/telegram/api/types'
import { runBot } from '@/main'

const MIGRATION_PATH = resolve(import.meta.dir, '../migrations/001_initial.sql')

function setupCloneEnv(dir: string) {
  const dbPath = join(dir, 'clone.db')
  const seed = new Database(dbPath, { create: true, readwrite: true, strict: true })
  seed.exec(readFileSync(MIGRATION_PATH, 'utf8'))
  seed.close()
  return {
    BOT_CLONE_MODE: 'true',
    TEST_TELEGRAM_BOT_API_KEY: '999:CLONE_TOKEN',
    TEST_ALLOWED_USER_ID: '77',
    TEST_DATABASE_PATH: dbPath,
    TEST_WORKSPACES_DIR: join(dir, 'workspaces-test'),
    TELEGRAM_BOT_API_KEY: '111:PROD_TOKEN',
    ALLOWED_USER_ID: '77',
    DATABASE_PATH: join(dir, 'prod.db'),
    WORKSPACES_DIR: join(dir, 'workspaces'),
  }
}

function fakeApi(me: ITelegramUser, extra: Partial<ITelegramApi> = {}): ITelegramApi {
  return {
    getMe: async () => me,
    getUpdates: async () => [],
    createForumTopic: async ({ name }) => ({ message_thread_id: 501, name, icon_color: 0 }),
    editForumTopic: async () => true,
    sendRichMessage: async ({ chat_id }) => ({ message_id: 1, date: 0, chat: { id: Number(chat_id), type: 'private' } }),
    sendRichMessageDraft: async () => true,
    editMessageText: async () => true,
    sendMessage: async ({ chat_id }) => ({ message_id: 2, date: 0, chat: { id: Number(chat_id), type: 'private' } }),
    sendPhoto: async ({ chat_id }) => ({ message_id: 3, date: 0, chat: { id: Number(chat_id), type: 'private' } }),
    sendDocument: async ({ chat_id }) => ({ message_id: 4, date: 0, chat: { id: Number(chat_id), type: 'private' } }),
    sendWidget: async ({ chat_id }) => ({ message_id: 5, date: 0, chat: { id: Number(chat_id), type: 'private' } }),
    answerWidgetQuery: async () => true,
    editMessageWidgetData: async () => true,
    getFile: async ({ file_id }) => ({ file_id, file_unique_id: `u-${file_id}`, file_path: 'documents/file.bin' }),
    downloadFile: async () => new Uint8Array([1, 2, 3]),
    answerCallbackQuery: async () => true,
    deleteMessage: async () => true,
    ...extra,
  }
}

describe('runBot', () => {
  test('fails closed and closes DB when has_topics_enabled is not true', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-main-'))
    try {
      const environment = setupCloneEnv(dir)
      let closed = false
      const { openStorage } = await import('@/storage/open-storage')
      await expect(runBot({
        environment,
        root: dir,
        createApi: () => fakeApi({ id: 55, is_bot: true, first_name: 'Jarvis', has_topics_enabled: false }),
        openDb: (path) => {
          const storage = openStorage(path)
          const originalClose = storage.database.close.bind(storage.database)
          storage.database.close = () => { closed = true; originalClose() }
          return storage
        },
      })).rejects.toThrow('has_topics_enabled')
      expect(closed).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('verifies getMe, logs allows_users_to_create_topics, routes updates, and closes DB on abort', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-main-'))
    try {
      const environment = setupCloneEnv(dir)
      const abort = new AbortController()
      const infoLogs: string[] = []
      const sent: unknown[] = []
      const createdTopics: string[] = []
      let closed = false
      let pollCalls = 0
      const { openStorage } = await import('@/storage/open-storage')
      const api = fakeApi(
        { id: 55, is_bot: true, first_name: 'Jarvis', has_topics_enabled: true, allows_users_to_create_topics: false },
        {
          createForumTopic: async ({ name }) => {
            createdTopics.push(name)
            return { message_thread_id: createdTopics.length + 100, name, icon_color: 0 }
          },
          sendRichMessage: async (params) => {
            sent.push(params)
            return { message_id: 1, date: 0, chat: { id: Number(params.chat_id), type: 'private' } }
          },
          getUpdates: async () => {
            if (++pollCalls === 1) {
              return [{ update_id: 1, message: { message_id: 10, date: 0, chat: { id: 77, type: 'private' }, from: { id: 77, is_bot: false, first_name: 'User' }, text: '/start' } }]
            }
            abort.abort()
            return []
          },
        },
      )

      await runBot({
        environment,
        root: dir,
        signal: abort.signal,
        logger: { info: (message) => { infoLogs.push(message) }, error: () => {} },
        createApi: () => api,
        openDb: (path) => {
          const storage = openStorage(path)
          const originalClose = storage.database.close.bind(storage.database)
          storage.database.close = () => { closed = true; originalClose() }
          return storage
        },
      })

      expect(closed).toBe(true)
      expect(infoLogs.some((line) => line.includes('allows_users_to_create_topics=false'))).toBe(true)
      expect(createdTopics).toEqual(['Inbox', 'Daemon'])
      expect(sent).toHaveLength(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('wires OpenCode bridge for incoming topic messages and streams response', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-main-'))
    try {
      const environment = setupCloneEnv(dir)
      const abort = new AbortController()
      const drafts: unknown[] = []
      const sent: unknown[] = []
      const prompts: string[] = []
      let closed = false
      let pollCalls = 0
      const { openStorage } = await import('@/storage/open-storage')
      const api = fakeApi(
        { id: 55, is_bot: true, first_name: 'Jarvis', has_topics_enabled: true },
        {
          sendRichMessageDraft: async (params) => { drafts.push(params); return true },
          sendRichMessage: async (params) => {
            sent.push(params)
            return { message_id: 1, date: 0, chat: { id: Number(params.chat_id), type: 'private' } }
          },
          getUpdates: async () => {
            if (++pollCalls === 1) {
              return [{ update_id: 1, message: { message_id: 10, message_thread_id: 300, date: 0, chat: { id: 77, type: 'private' }, from: { id: 77, is_bot: false, first_name: 'User' }, text: 'Посчитай 2+2' } }]
            }
            if (pollCalls === 2) {
              await new Promise((resolve) => setTimeout(resolve, 25))
              abort.abort()
            }
            return []
          },
        },
      )

      await runBot({
        environment,
        root: dir,
        signal: abort.signal,
        logger: { info: () => {}, error: () => {} },
        createApi: () => api,
        bridge: {
          runPrompt: async ({ text, onText }) => {
            prompts.push(text)
            onText?.('4')
            return { sessionId: 'sess-1', status: 'succeeded', text: 'Ответ: 4' }
          },
        },
        openDb: (path) => {
          const storage = openStorage(path)
          const originalClose = storage.database.close.bind(storage.database)
          storage.database.close = () => { closed = true; originalClose() }
          return storage
        },
      })

      expect(closed).toBe(true)
      expect(prompts).toEqual(['Посчитай 2+2'])
      expect(drafts.length).toBeGreaterThanOrEqual(1)
      expect(sent).toEqual([{ chat_id: 77, message_thread_id: 300, rich_message: { markdown: 'Ответ: 4' } }])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('routes /providers and /models commands to SettingsController without invoking bridge.runPrompt', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-main-'))
    try {
      const environment = setupCloneEnv(dir)
      const abort = new AbortController()
      const sentPanels: Array<{ text: string; hasKeyboard: boolean }> = []
      const prompts: string[] = []
      let pollCalls = 0
      const api = fakeApi(
        { id: 55, is_bot: true, first_name: 'Jarvis', has_topics_enabled: true },
        {
          sendRichMessage: async (params) => {
            sentPanels.push({ text: params.rich_message.markdown ?? '', hasKeyboard: Boolean(params.reply_markup?.inline_keyboard?.length) })
            return { message_id: 1, date: 0, chat: { id: Number(params.chat_id), type: 'private' } }
          },
          getUpdates: async () => {
            if (++pollCalls === 1) {
              return [{ update_id: 1, message: { message_id: 10, message_thread_id: 300, date: 0, chat: { id: 77, type: 'private' }, from: { id: 77, is_bot: false, first_name: 'User' }, text: '/providers' } }]
            }
            abort.abort()
            return []
          },
        },
      )

      await runBot({
        environment,
        root: dir,
        signal: abort.signal,
        logger: { info: () => {}, error: () => {} },
        createApi: () => api,
        bridge: {
          runPrompt: async ({ text }) => {
            prompts.push(text)
            return { sessionId: 's1', status: 'succeeded', text: 'nope' }
          },
        },
        providerService: {
          canEditCustomConfig: () => true,
          missingConfigHint: () => '',
          listIntegrations: async () => [{ id: 'openrouter', name: 'OpenRouter', connectedCount: 1, hasKeyMethod: true, oauthMethods: [] }],
          listProviders: async () => [{ id: 'openrouter', name: 'OpenRouter', activation: 'enabled' }],
          listModels: async () => [],
          getDefaultModel: async () => null,
          connectApiKey: async () => {},
          listCredentials: async () => [],
          activateCredential: async () => {},
          removeCredential: async () => {},
          startOAuth: async () => ({ attemptId: 'a', url: 'https://x', instructions: 'i', mode: 'auto', paste: false }),
          pollOAuthStatus: async () => ({ status: 'complete' }),
          completeOAuth: async () => {},
          cancelOAuth: async () => {},
          addCustomProvider: async () => {},
          addCustomModel: async () => {},
          removeCustomModel: async () => false,
          selectModelForThread: async () => 's1',
          setDefaultModel: async () => {},
          getThreadInputCapabilities: async () => ({ supportsImage: true, supportsPdf: true, supportsAudio: false, isKnown: true }),
        },
      })

      expect(prompts).toEqual([])
      expect(sentPanels).toHaveLength(1)
      expect(sentPanels[0]?.text).toContain('Провайдеры OpenCode')
      expect(sentPanels[0]?.hasKeyboard).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('saves incoming files to uploads/ and delivers inline images and uncompressed documents', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-main-'))
    try {
      const { writeFileSync } = await import('node:fs')
      const environment = setupCloneEnv(dir)
      const abort = new AbortController()
      const richCalls: unknown[] = []
      const docCalls: unknown[] = []
      const receivedPrompts: string[] = []
      let pollCalls = 0
      const api = fakeApi(
        { id: 55, is_bot: true, first_name: 'Jarvis', has_topics_enabled: true },
        {
          getFile: async () => ({ file_id: 'doc-1', file_unique_id: 'u-1', file_path: 'documents/input.csv' }),
          downloadFile: async () => new TextEncoder().encode('x,y\n1,2\n'),
          sendRichMessage: async (params) => {
            richCalls.push(params)
            return { message_id: 1, date: 0, chat: { id: 77, type: 'private' } }
          },
          sendDocument: async (params) => {
            docCalls.push(params)
            return { message_id: 2, date: 0, chat: { id: 77, type: 'private' } }
          },
          getUpdates: async () => {
            if (++pollCalls === 1) {
              return [{
                update_id: 1,
                message: {
                  message_id: 10,
                  message_thread_id: 300,
                  date: 0,
                  chat: { id: 77, type: 'private' },
                  from: { id: 77, is_bot: false, first_name: 'User' },
                  caption: 'Построй график',
                  document: { file_id: 'doc-1', file_unique_id: 'u-1', file_name: 'input.csv', mime_type: 'text/csv' },
                } as never,
              }]
            }
            if (pollCalls === 2) {
              await new Promise((resolve) => setTimeout(resolve, 40))
              abort.abort()
            }
            return []
          },
        },
      )

      await runBot({
        environment,
        root: dir,
        signal: abort.signal,
        logger: { info: () => {}, error: () => {} },
        createApi: () => api,
        bridge: {
          runPrompt: async ({ thread, text }) => {
            receivedPrompts.push(text)
            writeFileSync(join(thread.workspacePath, 'plot.png'), new Uint8Array([137, 80, 78, 71]))
            return {
              sessionId: 'sess-1',
              status: 'succeeded',
              text: 'Готово:\n![Plot](plot.png)\n[Original](tg-document:plot.png)',
            }
          },
        },
      })

      expect(receivedPrompts[0]).toContain('uploads/input.csv')
      expect(receivedPrompts[0]).toContain('Построй график')
      const rich = richCalls[0] as { rich_message: { markdown: string; media?: unknown[] }; attachments?: unknown[] }
      expect(rich.rich_message.markdown).toContain('tg://photo?id=media_1')
      expect(rich.attachments).toHaveLength(1)
      expect(docCalls).toHaveLength(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
