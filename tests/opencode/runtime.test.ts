import { describe, expect, test } from 'bun:test'
import { ThreadQueue } from '@/opencode/runtime/ThreadQueue'
import { TopicAgentRunner } from '@/opencode/runtime/TopicAgentRunner'
import { DraftRegistry } from '@/telegram/streaming/DraftRegistry'
import type { ISendRichMessageDraftParams } from '@/telegram/api/types'
import type { IOpenCodeBridge, IOpenCodeRunOptions, IOpenCodeRunResult } from '@/opencode/client/opencode-types'
import type { IThread } from '@/threads/thread-types'

function makeThread(id: number, threadId: number | null): IThread {
  return {
    id,
    botId: 55,
    chatId: 77,
    messageThreadId: threadId,
    kind: threadId === null ? 'general' : 'dynamic',
    title: `Topic ${id}`,
    profile: 'dynamic',
    workspacePath: `/w/55/77/${threadId ?? 'general'}`,
    opencodeSessionId: null,
    shouldRename: false,
  }
}

describe('ThreadQueue', () => {
  test('serializes same key even after error and runs distinct keys in parallel', async () => {
    const errors: unknown[] = []
    const queue = new ThreadQueue((error) => { errors.push(error) })
    const log: string[] = []
    let releaseFirst = () => {}
    const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve })

    const p1 = queue.enqueue('t:1', async () => {
      log.push('t1-start')
      await firstGate
      throw new Error('boom')
    })
    const p2 = queue.enqueue('t:1', async () => {
      log.push('t1-second')
    })
    const p3 = queue.enqueue('t:2', async () => {
      log.push('t2-parallel')
    })

    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(log).toEqual(['t1-start', 't2-parallel'])

    releaseFirst()
    await Promise.all([p1, p2, p3])
    expect(log).toEqual(['t1-start', 't2-parallel', 't1-second'])
    expect(errors).toHaveLength(1)
  })
})

describe('TopicAgentRunner', () => {
  test('streams parallel topics and cancels only the stopped draft without late delivery', async () => {
    const drafts: ISendRichMessageDraftParams[] = []
    const delivered: Array<{ threadId: number | null; text: string }> = []
    const registry = new DraftRegistry()

    let releaseFirst = () => {}
    const firstWait = new Promise<void>((resolve) => { releaseFirst = resolve })

    const bridge: IOpenCodeBridge = {
      runPrompt: async (options: IOpenCodeRunOptions): Promise<IOpenCodeRunResult> => {
        if (options.thread.messageThreadId === 101) {
          options.onThinking?.('Считаю интеграл...')
          await new Promise<void>((resolve) => {
            if (options.signal?.aborted) { resolve(); return }
            options.signal?.addEventListener('abort', () => resolve(), { once: true })
          })
          return { sessionId: 's1', status: 'interrupted', text: '' }
        }
        await firstWait
        options.onText?.('Быстрый ответ')
        return { sessionId: 's2', status: 'succeeded', text: 'Быстрый ответ финал' }
      },
    }

    const runner = new TopicAgentRunner({
      bridge,
      registry,
      draftApi: { sendRichMessageDraft: async (params) => { drafts.push(params); return true } },
      delivery: { send: async (threadId, text) => { delivered.push({ threadId, text }) } },
      heartbeatMs: 1_000,
    })

    const firstRun = runner.run(makeThread(1, 101), 'долгий расчёт')
    const secondRun = runner.run(makeThread(2, 202), 'второй топик')
    await new Promise((resolve) => setTimeout(resolve, 15))

    const draft101 = drafts.find((d) => d.message_thread_id === 101)?.draft_id
    expect(draft101).toBeDefined()
    const stopEvent = { chat: { id: 77, type: 'private' as const }, message_thread_id: 101, draft_id: draft101! }
    expect(runner.ownsStop(stopEvent)).toBe(true)
    expect(runner.stopDraft(stopEvent)).toBe(true)

    releaseFirst()
    await Promise.all([firstRun, secondRun])

    expect(delivered).toEqual([{ threadId: 202, text: 'Быстрый ответ финал' }])
  })
})
