import { describe, expect, test } from 'bun:test'
import { BotController } from '@/telegram/updates/BotController'
import type { IOpenCodeAttachment } from '@/opencode/client'
import type { ICallbackQuery, IMessage, IStoppedGeneration, IUpdate, IWidgetQuery } from '@/telegram/auth/update-types'
import type { IIncomingMediaHandler } from '@/telegram/media'
import type { ISettingsHandler } from '@/telegram/settings'
import type { IWidgetQueryHandler } from '@/telegram/widgets'
import type { IThread } from '@/threads/thread-types'

const user = { id: 77, is_bot: false }
const chat = { id: 77, type: 'private' as const }
const baseThread: IThread = {
  id: 1,
  botId: 55,
  chatId: 77,
  messageThreadId: 101,
  kind: 'dynamic',
  title: 'New',
  profile: 'dynamic',
  workspacePath: '/w',
  opencodeSessionId: null,
  shouldRename: true,
}

function createController(
  ownedDraftId = 42,
  settings?: ISettingsHandler,
  media?: IIncomingMediaHandler,
  widgets?: IWidgetQueryHandler,
) {
  const sent: Array<{ threadId: number | null; text: string }> = []
  const renames: string[] = []
  const created: Array<{ threadId: number; title: string; implicit: boolean }> = []
  const runs: Array<{ thread: IThread; text: string; attachments?: IOpenCodeAttachment[] }> = []
  const stopped: IStoppedGeneration[] = []

  const router = {
    resolve: async (threadId: number | null) => ({
      ...baseThread,
      messageThreadId: threadId,
      kind: threadId === null ? 'general' as const : 'dynamic' as const,
    }),
    registerCreated: async (threadId: number, title: string, implicit: boolean) => {
      created.push({ threadId, title, implicit })
      return baseThread
    },
    renameFromText: async (_threadId: number, text: string) => { renames.push(text) },
    ensureSystemTopics: async () => ({ inbox: baseThread, daemon: baseThread }),
  }
  const delivery = { send: async (threadId: number | null, text: string) => { sent.push({ threadId, text }) } }
  const agent = {
    ownsStop: (stop: IStoppedGeneration) => stop.draft_id === ownedDraftId,
    stopDraft: (stop: IStoppedGeneration) => {
      if (stop.draft_id !== ownedDraftId) return false
      stopped.push(stop)
      return true
    },
    run: async (thread: IThread, text: string, attachments?: IOpenCodeAttachment[]) => { runs.push({ thread, text, attachments }) },
  }

  return {
    controller: new BotController(77, router, delivery, agent, settings, media, widgets),
    sent,
    renames,
    created,
    runs,
    stopped,
  }
}

describe('BotController', () => {
  test('ignores unauthorized messages without touching the router', async () => {
    const { controller, sent, renames, runs } = createController()
    const update: IUpdate = { update_id: 1, message: { message_id: 1, chat, from: { ...user, id: 4 }, message_thread_id: 101, text: 'hello' } }
    await controller.handle(update)
    expect(sent).toHaveLength(0)
    expect(renames).toHaveLength(0)
    expect(runs).toHaveLength(0)
  })

  test('registers an implicitly named topic and dispatches first text to agent', async () => {
    const { controller, created, renames, runs } = createController()
    await controller.handle({ update_id: 1, message: { message_id: 1, chat, from: user, message_thread_id: 101, forum_topic_created: { name: 'New', is_name_implicit: true } } })
    await controller.handle({ update_id: 2, message: { message_id: 2, chat, from: user, message_thread_id: 101, text: 'Теория поля' } })
    expect(created).toEqual([{ threadId: 101, title: 'New', implicit: true }])
    expect(renames).toEqual(['Теория поля'])
    expect(runs).toHaveLength(1)
    expect(runs[0]?.thread.messageThreadId).toBe(101)
    expect(runs[0]?.text).toBe('Теория поля')
  })

  test('handles /start in General without inventing a thread id', async () => {
    const { controller, sent, runs } = createController()
    await controller.handle({ update_id: 1, message: { message_id: 1, chat, from: user, text: '/start' } })
    expect(sent[0]?.threadId).toBeNull()
    expect(runs).toHaveLength(0)
  })

  test('routes owned stopped_message_generation to agent.stopDraft and ignores unowned stops', async () => {
    const { controller, stopped } = createController(42)
    await controller.handle({ update_id: 1, stopped_message_generation: { chat, message_thread_id: 101, draft_id: 999 } })
    expect(stopped).toHaveLength(0)

    await controller.handle({ update_id: 2, stopped_message_generation: { chat, message_thread_id: 101, draft_id: 42 } })
    expect(stopped).toEqual([{ chat, message_thread_id: 101, draft_id: 42 }])
  })

  test('intercepts settings callbacks and wizard messages before topic rename or agent execution', async () => {
    const handledCallbacks: ICallbackQuery[] = []
    const handledMessages: Array<{ threadId: number | null; text?: string }> = []
    const settings: ISettingsHandler = {
      handleCallback: async (query) => {
        if (!query.data?.startsWith('cfg:')) return false
        handledCallbacks.push(query)
        return true
      },
      handleMessage: async (thread, message: IMessage) => {
        if (message.text !== 'sk-secret-key') return false
        handledMessages.push({ threadId: thread.messageThreadId, text: message.text })
        return true
      },
    }
    const { controller, renames, runs, sent } = createController(42, settings)

    await controller.handle({ update_id: 1, callback_query: { id: 'cb-1', from: user, data: 'cfg:1', message: { message_id: 9, chat, message_thread_id: 101 } } })
    expect(handledCallbacks).toHaveLength(1)
    expect(sent).toHaveLength(0)

    await controller.handle({ update_id: 2, message: { message_id: 10, chat, from: user, message_thread_id: 101, text: 'sk-secret-key' } })
    expect(handledMessages).toEqual([{ threadId: 101, text: 'sk-secret-key' }])
    expect(renames).toHaveLength(0)
    expect(runs).toHaveLength(0)
  })

  test('routes incoming media messages to media handler and renames implicit topics from caption', async () => {
    const media: IIncomingMediaHandler = {
      hasMedia: (message) => Boolean(message.photo?.length),
      handleMedia: async (thread, message, dispatch) => {
        dispatch(thread, `[saved] ${message.caption ?? ''}`, [{ uri: 'file:///w/uploads/photo.jpg', name: 'photo.jpg' }])
      },
      dispose: () => {},
    }
    const { controller, renames, runs } = createController(42, undefined, media)
    await controller.handle({
      update_id: 3,
      message: {
        message_id: 11,
        chat,
        from: user,
        message_thread_id: 101,
        caption: 'График резонанса',
        photo: [{ file_id: 'p1', file_unique_id: 'u1', width: 800, height: 600 }],
      },
    })
    await Promise.resolve()
    expect(renames).toEqual(['График резонанса'])
    expect(runs).toHaveLength(1)
    expect(runs[0]?.attachments).toEqual([{ uri: 'file:///w/uploads/photo.jpg', name: 'photo.jpg' }])
  })

  test('routes authorized widget_query directly to widget handler without invoking agent', async () => {
    const received: IWidgetQuery[] = []
    const widgets: IWidgetQueryHandler = {
      handleWidgetQuery: async (query) => { received.push(query) },
    }
    const { controller, runs } = createController(42, undefined, undefined, widgets)
    await controller.handle({
      update_id: 9,
      widget_query: { id: 'wq-1', from: user, chat, message_id: 50, data: 'ws:a1b2c3:1.2,0.4' },
    })
    expect(received).toHaveLength(1)
    expect(received[0]?.data).toBe('ws:a1b2c3:1.2,0.4')
    expect(runs).toHaveLength(0)
  })
})
