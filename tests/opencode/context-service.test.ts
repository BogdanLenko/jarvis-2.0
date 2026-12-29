import { describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  SessionContextService,
  computeEffectiveContextLimit,
  ensureDefaultCompactionConfig,
  inspectSessionUsage,
  type IModelLimitCache,
  type ISessionContextClient,
} from '@/opencode/context'
import { MemoryThreadStore } from '@/storage/MemoryThreadStore'
import type { IThread } from '@/threads/thread-types'

type TMessageList = Awaited<ReturnType<ISessionContextClient['message']['list']>>['data']
type TModelList = Awaited<ReturnType<NonNullable<ISessionContextClient['model']>['list']>>['data']

function makeThread(sessionId: string | null = 'sess-1'): IThread {
  return {
    id: 1, botId: 10, chatId: 20, messageThreadId: 30, kind: 'dynamic', title: 'Physics',
    profile: 'dynamic', workspacePath: '/w/10/20/30', opencodeSessionId: sessionId, shouldRename: false,
  }
}

function makeFakeClient(options: {
  messages?: TMessageList
  models?: TModelList
  modelRef?: { providerID: string; id: string }
  cost?: number
  onCompact?: (sessionID: string) => void
  onModelList?: () => void
  compactError?: Error
} = {}): ISessionContextClient {
  return {
    session: {
      get: async ({ sessionID }) => ({
        id: sessionID,
        projectID: 'proj-1',
        location: { directory: '/w/10/20/30' },
        cost: options.cost ?? 0.042,
        tokens: { input: 50_000, output: 4_000, reasoning: 500, cache: { read: 30_000, write: 1_000 } },
        time: { created: 1, updated: 2 },
        ...(options.modelRef ? { model: options.modelRef } : {}),
      }),
      compact: async ({ sessionID }) => {
        if (options.compactError) throw options.compactError
        options.onCompact?.(sessionID)
        return {
          id: 'cmp-1', sessionID, time: { created: 3 }, type: 'compaction', payload: {}, delivery: 'queue',
        }
      },
    },
    message: {
      list: async () => ({
        data: options.messages ?? [],
        cursor: { next: null, previous: null },
      }),
    },
    model: {
      list: async () => {
        options.onModelList?.()
        return { location: { directory: '/w/10/20/30' }, data: options.models ?? [] }
      },
      default: async () => ({ location: { directory: '/w/10/20/30' }, data: null }),
    },
    experimental: {
      session: {
        wait: async () => {},
      },
    },
  }
}

function makeModelEntry(providerID: string, modelID: string, context: number): TModelList[number] {
  return {
    id: `${providerID}/${modelID}`, modelID, providerID, name: modelID,
    capabilities: { tools: true, input: ['text'], output: ['text'] },
    variants: [], time: { released: 0 }, cost: [], status: 'active', enabled: true,
    limit: { context, output: 4096 },
  }
}

function makeAssistantMessage(id: string, input: number, cacheRead: number, output = 1000): TMessageList[number] {
  return {
    id, type: 'assistant', time: { created: 2 }, agent: 'build',
    model: { providerID: 'openrouter', id: 'google/gemini-2.5-pro' },
    content: [{ type: 'text', text: 'ok' }],
    tokens: { input, output, reasoning: 0, cache: { read: cacheRead, write: 0 } },
  }
}

describe('computeEffectiveContextLimit', () => {
  test('caps large model windows at configured max and smaller windows at 75%', () => {
    expect(computeEffectiveContextLimit(80_000, 1_000_000)).toBe(80_000)
    expect(computeEffectiveContextLimit(80_000, 64_000)).toBe(48_000)
    expect(computeEffectiveContextLimit(80_000)).toBe(80_000)
    expect(computeEffectiveContextLimit(0, 1_000_000)).toBeNull()
  })
})

describe('inspectSessionUsage', () => {
  test('sums assistant context tokens including cache and caches model limits', async () => {
    let modelListCalls = 0
    const cache: IModelLimitCache = { loadedAt: 0, entries: [] }
    const client = makeFakeClient({
      messages: [makeAssistantMessage('m-2', 20_000, 65_000, 2_000)],
      models: [makeModelEntry('openrouter', 'google/gemini-2.5-pro', 1_000_000)],
      onModelList: () => { modelListCalls += 1 },
    })

    const first = await inspectSessionUsage(client, 'sess-1', 80_000, { modelCache: cache, now: () => 1_000 })
    const second = await inspectSessionUsage(client, 'sess-1', 80_000, { modelCache: cache, now: () => 2_000 })

    expect(first.contextTokens).toBe(87_000)
    expect(first.modelContextWindow).toBe(1_000_000)
    expect(first.effectiveLimit).toBe(80_000)
    expect(first.usagePercent).toBe(109)
    expect(first.lastAssistantMessageId).toBe('m-2')
    expect(first.wasJustCompacted).toBe(false)
    expect(second.contextTokens).toBe(87_000)
    expect(modelListCalls).toBe(1)
  })

  test('stops at completed compaction and marks wasJustCompacted', async () => {
    const client = makeFakeClient({
      messages: [
        {
          id: 'cmp-done', type: 'compaction', time: { created: 3 }, status: 'completed',
          reason: 'auto', summary: 'summary',
          tokens: { input: 1000, output: 1200, reasoning: 0, cache: { read: 0, write: 0 } },
        },
        makeAssistantMessage('m-old', 90_000, 5_000),
      ],
    })
    const snapshot = await inspectSessionUsage(client, 'sess-1', 80_000)
    expect(snapshot.wasJustCompacted).toBe(true)
    expect(snapshot.contextTokens).toBe(1_200)
  })
})

describe('SessionContextService', () => {
  test('auto-compacts once per assistant message when threshold is reached', async () => {
    const store = new MemoryThreadStore()
    const compacted: string[] = []
    const client = makeFakeClient({
      messages: [makeAssistantMessage('m-big', 50_000, 35_000)],
      onCompact: (id) => { compacted.push(id) },
    })
    const service = new SessionContextService({ client, store, maxContextTokens: 80_000 })
    const thread = makeThread('sess-1')

    const first = await service.maybeAutoCompact(thread)
    const second = await service.maybeAutoCompact(thread)

    expect(first.compacted).toBe(true)
    expect(first.reason).toBe('compacted')
    expect(first.beforeTokens).toBe(86_000)
    expect(second.compacted).toBe(false)
    expect(second.reason).toBe('below_threshold')
    expect(compacted).toEqual(['sess-1'])
  })

  test('skips auto-compact below threshold, when disabled, or when already compacted', async () => {
    const store = new MemoryThreadStore()
    let calls = 0
    const lowClient = makeFakeClient({
      messages: [makeAssistantMessage('m-low', 20_000, 10_000)],
      onCompact: () => { calls += 1 },
    })
    const lowService = new SessionContextService({ client: lowClient, store, maxContextTokens: 80_000 })
    expect((await lowService.maybeAutoCompact(makeThread('sess-1'))).reason).toBe('below_threshold')

    const disabledService = new SessionContextService({ client: lowClient, store, maxContextTokens: 0 })
    expect((await disabledService.maybeAutoCompact(makeThread('sess-1'))).reason).toBe('below_threshold')

    const compactedClient = makeFakeClient({
      messages: [{ id: 'c1', type: 'compaction', time: { created: 1 }, status: 'completed', reason: 'manual', summary: 's' }],
      onCompact: () => { calls += 1 },
    })
    const compactedService = new SessionContextService({ client: compactedClient, store, maxContextTokens: 80_000 })
    expect((await compactedService.maybeAutoCompact(makeThread('sess-1'))).reason).toBe('already_compacted')
    expect(calls).toBe(0)
  })

  test('swallows errors in maybeAutoCompact and resets session in store', async () => {
    const store = new MemoryThreadStore()
    const saved = await store.insert({
      botId: 1, chatId: 2, messageThreadId: 3, kind: 'dynamic', title: 'Lab',
      profile: 'dynamic', workspacePath: '/w', opencodeSessionId: 'sess-reset', shouldRename: false,
    })
    const errors: unknown[] = []
    const resetIds: string[] = []
    const client = makeFakeClient({
      messages: [makeAssistantMessage('m-big', 90_000, 0)],
      compactError: new Error('boom'),
    })
    const service = new SessionContextService({
      client, store, maxContextTokens: 80_000,
      onSessionReset: (id) => { resetIds.push(id) },
      onError: (err) => { errors.push(err) },
    })

    const failed = await service.maybeAutoCompact(saved)
    expect(failed.compacted).toBe(false)
    expect(failed.reason).toBe('failed')
    expect(failed.errorMessage).toBe('boom')

    expect(await service.resetThreadSession(saved)).toBe(true)
    expect(saved.opencodeSessionId).toBeNull()
    expect((await store.getByAddress(1, 2, 3))?.opencodeSessionId).toBeNull()
    expect(resetIds).toEqual(['sess-reset'])
    expect(await service.resetThreadSession(saved)).toBe(false)
  })
})

describe('ensureDefaultCompactionConfig', () => {
  test('writes default compaction block only when absent', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-ctx-'))
    try {
      const configPath = join(dir, 'opencode.json')
      writeFileSync(configPath, JSON.stringify({ model: 'openrouter/foo' }))
      expect(await ensureDefaultCompactionConfig(configPath)).toBe(true)
      const parsed = JSON.parse(readFileSync(configPath, 'utf8')) as Record<string, unknown>
      expect(parsed.compaction).toEqual({ auto: true, keep: { tokens: 16_000 } })
      expect(parsed.model).toBe('openrouter/foo')

      writeFileSync(configPath, JSON.stringify({ compaction: { auto: false, keep: { tokens: 5000 } } }))
      expect(await ensureDefaultCompactionConfig(configPath)).toBe(false)
      const untouched = JSON.parse(readFileSync(configPath, 'utf8')) as Record<string, unknown>
      expect(untouched.compaction).toEqual({ auto: false, keep: { tokens: 5000 } })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
