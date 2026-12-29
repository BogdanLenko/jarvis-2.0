import { describe, expect, test } from 'bun:test'
import type { ICompactResult, ISessionContextService, ISessionUsageSnapshot } from '@/opencode/context'
import { TopicAgentRunner } from '@/opencode/runtime/TopicAgentRunner'
import type { IMessage } from '@/telegram/auth/update-types'
import { ContextCommandsController, formatUsageMessage } from '@/telegram/context'
import { DraftRegistry } from '@/telegram/streaming/DraftRegistry'
import type { IDraftApi } from '@/telegram/streaming/streaming-types'
import type { IThread } from '@/threads/thread-types'

function makeThread(sessionId: string | null = 'sess-1'): IThread {
  return {
    id: 1, botId: 1, chatId: 2, messageThreadId: 3, kind: 'dynamic', title: 'Math',
    profile: 'dynamic', workspacePath: '/w', opencodeSessionId: sessionId, shouldRename: false,
  }
}

function makeMessage(text: string): IMessage {
  return { message_id: 10, chat: { id: 2, type: 'private' }, from: { id: 2, is_bot: false }, text }
}

function makeSnapshot(overrides: Partial<ISessionUsageSnapshot> = {}): ISessionUsageSnapshot {
  return {
    sessionId: 'sess-1',
    modelRef: 'openrouter/google/gemini-2.5-pro',
    modelContextWindow: 1_000_000,
    contextTokens: 42_000,
    effectiveLimit: 80_000,
    usagePercent: 53,
    sessionCostUsd: 0.0325,
    sessionTokens: { input: 60_000, output: 5_000, reasoning: 0, cacheRead: 25_000, cacheWrite: 0 },
    wasJustCompacted: false,
    hasMessages: true,
    ...overrides,
  }
}

describe('ContextCommandsController', () => {
  test('/usage reports empty and active session stats', async () => {
    const sent: string[] = []
    let snapshot: ISessionUsageSnapshot | null = null
    const contextService: ISessionContextService = {
      configuredMaxTokens: 80_000,
      getUsage: async () => snapshot,
      compactThread: async () => ({ compacted: false, reason: 'no_session', beforeTokens: 0, effectiveLimit: null }),
      maybeAutoCompact: async () => ({ compacted: false, reason: 'below_threshold', beforeTokens: 0, effectiveLimit: null }),
      resetThreadSession: async () => false,
    }
    const controller = new ContextCommandsController({
      contextService,
      delivery: { send: async (_threadId, text) => { sent.push(text) } },
      enqueueAction: async (_thread, action) => { await action(new AbortController().signal) },
    })

    expect(await controller.handleMessage(makeThread(null), makeMessage('/usage'))).toBe(true)
    expect(sent[0]).toContain('Активной сессии ещё нет')

    snapshot = makeSnapshot()
    expect(await controller.handleMessage(makeThread('sess-1'), makeMessage('/usage@mybot'))).toBe(true)
    expect(sent[1]).toContain('42.0k / 80.0k (53%)')
    expect(sent[1]).toContain('1.00M токенов')
    expect(sent[1]).toContain('$0.0325')
    expect(formatUsageMessage(makeSnapshot({ wasJustCompacted: true, contextTokens: 1200 }), 80_000)).toContain('только что сжато')
  })

  test('/compact handles no_session, compacted, already_compacted, and failed', async () => {
    const sent: string[] = []
    const tasks: Promise<void>[] = []
    let nextResult: ICompactResult = { compacted: true, reason: 'compacted', beforeTokens: 64_000, effectiveLimit: 80_000 }
    const contextService: ISessionContextService = {
      configuredMaxTokens: 80_000,
      getUsage: async () => null,
      compactThread: async () => nextResult,
      maybeAutoCompact: async () => nextResult,
      resetThreadSession: async () => false,
    }
    const controller = new ContextCommandsController({
      contextService,
      delivery: { send: async (_threadId, text) => { sent.push(text) } },
      enqueueAction: (_thread, action) => {
        const promise = action(new AbortController().signal)
        tasks.push(promise)
        return promise
      },
    })

    await controller.handleMessage(makeThread(null), makeMessage('/compact'))
    expect(sent[0]).toContain('нет активной сессии')

    await controller.handleMessage(makeThread('sess-1'), makeMessage('/compact'))
    await Promise.all(tasks)
    expect(sent[1]).toContain('Сжимаю контекст')
    expect(sent[2]).toContain('64.0k')

    nextResult = { compacted: false, reason: 'already_compacted', beforeTokens: 1_000, effectiveLimit: 80_000 }
    await controller.handleMessage(makeThread('sess-1'), makeMessage('/compact'))
    await Promise.all(tasks)
    expect(sent[4]).toContain('уже только что сжата')

    nextResult = { compacted: false, reason: 'failed', beforeTokens: 60_000, effectiveLimit: 80_000, errorMessage: 'timeout' }
    await controller.handleMessage(makeThread('sess-1'), makeMessage('/compact'))
    await Promise.all(tasks)
    expect(sent[6]).toContain('timeout')
  })

  test('/new resets active session and handles clean thread', async () => {
    const sent: string[] = []
    const tasks: Promise<void>[] = []
    let hasSession = true
    const contextService: ISessionContextService = {
      configuredMaxTokens: 80_000,
      getUsage: async () => null,
      compactThread: async () => ({ compacted: false, reason: 'no_session', beforeTokens: 0, effectiveLimit: null }),
      maybeAutoCompact: async () => ({ compacted: false, reason: 'below_threshold', beforeTokens: 0, effectiveLimit: null }),
      resetThreadSession: async () => {
        const result = hasSession
        hasSession = false
        return result
      },
    }
    const controller = new ContextCommandsController({
      contextService,
      delivery: { send: async (_threadId, text) => { sent.push(text) } },
      enqueueAction: (_thread, action) => {
        const promise = action(new AbortController().signal)
        tasks.push(promise)
        return promise
      },
    })

    await controller.handleMessage(makeThread('sess-1'), makeMessage('/new'))
    await Promise.all(tasks)
    expect(sent[0]).toContain('сброшен')

    await controller.handleMessage(makeThread(null), makeMessage('/new'))
    await Promise.all(tasks)
    expect(sent[1]).toContain('уже чистая сессия')
  })
})

describe('TopicAgentRunner auto-compact integration', () => {
  test('updates thinking on pre-prompt compaction and sends notice after post-turn compaction', async () => {
    const delivered: string[] = []
    const draftTexts: string[] = []
    let callCount = 0
    const contextService: ISessionContextService = {
      configuredMaxTokens: 80_000,
      getUsage: async () => null,
      compactThread: async () => ({ compacted: false, reason: 'below_threshold', beforeTokens: 0, effectiveLimit: null }),
      maybeAutoCompact: async (_thread, _signal, onStart) => {
        callCount += 1
        if (callCount === 1) {
          onStart?.()
          return { compacted: true, reason: 'compacted', beforeTokens: 82_000, effectiveLimit: 80_000 }
        }
        return { compacted: true, reason: 'compacted', beforeTokens: 85_000, effectiveLimit: 80_000 }
      },
      resetThreadSession: async () => false,
    }
    const draftApi: IDraftApi = {
      sendRichMessageDraft: async ({ rich_message }) => { draftTexts.push(JSON.stringify(rich_message)); return true },
    }
    const runner = new TopicAgentRunner({
      bridge: {
        runPrompt: async () => ({ sessionId: 'sess-1', status: 'succeeded', text: 'Answer' }),
      },
      registry: new DraftRegistry(),
      draftApi,
      delivery: { send: async (_threadId, text) => { delivered.push(text) } },
      contextService,
    })

    await runner.run(makeThread('sess-1'), 'Hello')
    await runner.drain()

    expect(callCount).toBe(2)
    expect(draftTexts.some((text) => text.includes('Сжимаю контекст'))).toBe(true)
    expect(delivered[0]).toBe('Answer')
    expect(delivered[1]).toContain('85.0k / 80.0k')
    expect(delivered[1]).toContain('автоматически сжата')
  })
})
