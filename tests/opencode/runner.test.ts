import { describe, expect, test } from 'bun:test'
import type { OpenCodeEvent } from '@opencode/client'
import { MemoryThreadStore } from '@/storage/MemoryThreadStore'
import type { IOpenCodeRawClient } from '@/opencode/client/opencode-types'
import { extractReplyAfterReceipt } from '@/opencode/runner/extract-reply'
import { OpenCodeBridge } from '@/opencode/runner/OpenCodeBridge'
import type { IThread } from '@/threads/thread-types'

function makeThread(overrides: Partial<IThread> = {}): IThread {
  return {
    id: 1,
    botId: 55,
    chatId: 77,
    messageThreadId: 10,
    kind: 'dynamic',
    title: 'Physics',
    profile: 'dynamic',
    workspacePath: '/w/55/77/10',
    opencodeSessionId: null,
    shouldRename: false,
    ...overrides,
  }
}

function createFakeClient(handlers: {
  events?: () => AsyncIterable<OpenCodeEvent>
  pages?: Array<{
    data: Awaited<ReturnType<IOpenCodeRawClient['message']['list']>>['data']
    next?: string | null
  }>
  onCreate?: (input: unknown) => void
  onPrompt?: (input: unknown) => void
  onWait?: (signal?: AbortSignal) => Promise<void>
  onInterrupt?: (input: unknown) => void
  onPermissionReply?: (input: unknown) => void
  onInstructionsPut?: (input: unknown) => void
  onSwitchModel?: (input: unknown) => void
} = {}): IOpenCodeRawClient {
  let pageCalls = 0
  return {
    session: {
      create: async (input) => {
        handlers.onCreate?.(input)
        return {
          id: 'sess-created',
          projectID: 'proj-1',
          location: { directory: '/w/55/77/10' },
          cost: 0,
          tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
          time: { created: 1, updated: 1 },
        }
      },
      switchModel: async (input) => { handlers.onSwitchModel?.(input) },
      switchAgent: async () => {},
      prompt: async (input) => {
        handlers.onPrompt?.(input)
        return {
          id: 'msg-user-2',
          sessionID: input.sessionID,
          time: { created: 2 },
          type: 'user',
          payload: { text: input.text },
          delivery: 'queue',
        }
      },
      interrupt: async (input) => {
        handlers.onInterrupt?.(input)
        return { interrupted: true }
      },
    },
    experimental: {
      session: {
        wait: async (_input, requestOptions) => {
          await handlers.onWait?.(requestOptions?.signal)
        },
        instructions: {
          entry: {
            put: async (input) => {
              handlers.onInstructionsPut?.(input)
            },
          },
        },
      },
    },
    message: {
      list: async () => {
        const page = handlers.pages?.[pageCalls] ?? { data: [], next: null }
        pageCalls += 1
        return { data: page.data, cursor: { next: page.next ?? null, previous: null } }
      },
    },
    event: {
      subscribe: () => handlers.events ? handlers.events() : (async function* () {
        yield { id: 'ev-0', created: 1, type: 'server.connected', data: {} }
      })(),
    },
    permission: {
      reply: async (input) => {
        handlers.onPermissionReply?.(input)
      },
    },
  }
}

describe('extractReplyAfterReceipt', () => {
  test('pages desc message list to receipt id and checks idle outcome and assistant text', async () => {
    const client = createFakeClient({
      pages: [
        {
          data: [
            { id: 'msg-idle', type: 'idle', time: { created: 5 }, outcome: 'succeeded' },
            {
              id: 'msg-asst-2',
              type: 'assistant',
              time: { created: 4 },
              agent: 'build',
              model: { id: 'm', providerID: 'p' },
              content: [{ type: 'text', text: 'Second block' }],
            },
          ],
          next: 'cursor-1',
        },
        {
          data: [
            {
              id: 'msg-asst-1',
              type: 'assistant',
              time: { created: 3 },
              agent: 'build',
              model: { id: 'm', providerID: 'p' },
              content: [{ type: 'text', text: 'First block' }],
            },
            { id: 'msg-user-2', type: 'user', time: { created: 2 }, text: 'question' },
            { id: 'msg-old', type: 'assistant', time: { created: 1 }, agent: 'build', model: { id: 'm', providerID: 'p' }, content: [{ type: 'text', text: 'Ignore old' }] },
          ],
          next: null,
        },
      ],
    })

    const result = await extractReplyAfterReceipt(client, 'sess-1', 'msg-user-2')
    expect(result).toEqual({
      status: 'succeeded',
      text: 'First block\n\nSecond block',
    })
  })

  test('reports failed when idle outcome is failed even if wait finished', async () => {
    const client = createFakeClient({
      pages: [
        {
          data: [
            { id: 'msg-idle', type: 'idle', time: { created: 3 }, outcome: 'failed', error: { type: 'ProviderError', message: 'Rate limited' } },
            { id: 'msg-user-2', type: 'user', time: { created: 2 }, text: 'hi' },
          ],
          next: null,
        },
      ],
    })

    const result = await extractReplyAfterReceipt(client, 'sess-1', 'msg-user-2')
    expect(result.status).toBe('failed')
    expect(result.errorMessage).toContain('Rate limited')
  })
})

describe('OpenCodeBridge', () => {
  test('creates session, stores ID, injects instructions, filters events, and returns final text', async () => {
    const store = new MemoryThreadStore()
    const thread = await store.insert({
      botId: 55,
      chatId: 77,
      messageThreadId: 10,
      kind: 'dynamic',
      title: 'Physics',
      profile: 'dynamic',
      workspacePath: '/w/55/77/10',
      opencodeSessionId: null,
      shouldRename: false,
    })

    const permissionReplies: unknown[] = []
    const instructionsPuts: unknown[] = []
    const thinkingSeen: string[] = []
    const streamedText: string[] = []
    let releaseWait = () => {}
    const waitGate = new Promise<void>((resolve) => { releaseWait = resolve })

    const client = createFakeClient({
      onInstructionsPut: (input) => { instructionsPuts.push(input) },
      onPermissionReply: (input) => { permissionReplies.push(input) },
      onWait: async () => { await waitGate },
      events: async function* () {
        yield { id: 'e0', created: 1, type: 'server.connected', data: {} }
        await new Promise((resolve) => setTimeout(resolve, 10))
        yield {
          id: 'e1',
          created: 2,
          type: 'session.text.delta',
          location: { directory: '/other/workspace' },
          data: { sessionID: 'sess-created', assistantMessageID: 'a1', ordinal: 0, delta: 'WRONG LOC' },
        } as OpenCodeEvent
        yield {
          id: 'e2',
          created: 3,
          type: 'session.reasoning.started',
          location: { directory: '/w/55/77/10' },
          data: { sessionID: 'sess-created', assistantMessageID: 'a1', ordinal: 0 },
        } as OpenCodeEvent
        yield {
          id: 'e3',
          created: 4,
          type: 'permission.asked',
          location: { directory: '/w/55/77/10' },
          data: { id: 'perm-1', sessionID: 'sess-created', action: 'bash', resources: ['rm -rf'] },
        } as OpenCodeEvent
        yield {
          id: 'e4',
          created: 5,
          type: 'session.text.delta',
          location: { directory: '/w/55/77/10' },
          data: { sessionID: 'sess-created', assistantMessageID: 'a1', ordinal: 0, delta: 'Привет' },
        } as OpenCodeEvent
        yield {
          id: 'e5',
          created: 6,
          type: 'session.execution.succeeded',
          location: { directory: '/w/55/77/10' },
          data: { sessionID: 'sess-created' },
        } as OpenCodeEvent
        releaseWait()
      },
      pages: [
        {
          data: [
            { id: 'msg-idle', type: 'idle', time: { created: 5 }, outcome: 'succeeded' },
            { id: 'msg-asst', type: 'assistant', time: { created: 4 }, agent: 'build', model: { id: 'm', providerID: 'p' }, content: [{ type: 'text', text: 'Привет, мир!' }] },
            { id: 'msg-user-2', type: 'user', time: { created: 2 }, text: 'hi' },
          ],
          next: null,
        },
      ],
    })

    const bridge = new OpenCodeBridge({
      client,
      store,
      config: { baseUrl: 'http://127.0.0.1:4097', timeoutMs: 5_000, reconnectMs: 50, agent: 'build', model: { providerID: 'opencode', id: 'm1' } },
      systemInstructions: 'Be concise.',
    })

    const result = await bridge.runPrompt({
      thread,
      text: 'hi',
      onThinking: (status) => { thinkingSeen.push(status) },
      onText: (text) => { streamedText.push(text) },
    })

    expect(result).toEqual({ sessionId: 'sess-created', status: 'succeeded', text: 'Привет, мир!' })
    expect((await store.getByAddress(55, 77, 10))?.opencodeSessionId).toBe('sess-created')
    expect(instructionsPuts).toHaveLength(1)
    expect(permissionReplies).toEqual([{ sessionID: 'sess-created', requestID: 'perm-1', decision: 'reject', message: 'Permission approval is not enabled yet' }])
    expect(thinkingSeen.length).toBeGreaterThanOrEqual(1)
    expect(streamedText).toEqual(['Привет'])
  })

  test('calls session.interrupt when signal aborts', async () => {
    const store = new MemoryThreadStore()
    const thread = await store.insert({
      botId: 55,
      chatId: 77,
      messageThreadId: 10,
      kind: 'dynamic',
      title: 'Physics',
      profile: 'dynamic',
      workspacePath: '/w/55/77/10',
      opencodeSessionId: 'sess-existing',
      shouldRename: false,
    })

    const interrupted: unknown[] = []
    const controller = new AbortController()
    const client = createFakeClient({
      onInterrupt: (input) => { interrupted.push(input) },
      onWait: async (signal) => {
        await new Promise<void>((resolve) => {
          if (signal?.aborted) { resolve(); return }
          signal?.addEventListener('abort', () => resolve(), { once: true })
        })
      },
      events: async function* () {
        yield { id: 'e0', created: 1, type: 'server.connected', data: {} }
        await new Promise<void>((resolve) => {
          controller.signal.addEventListener('abort', () => resolve(), { once: true })
        })
      },
    })

    const bridge = new OpenCodeBridge({
      client,
      store,
      config: { baseUrl: 'http://127.0.0.1:4097', timeoutMs: 5_000, reconnectMs: 50 },
      systemInstructions: 'Be concise.',
    })

    setTimeout(() => { controller.abort() }, 15)
    const result = await bridge.runPrompt({ thread: makeThread({ ...thread }), text: 'long task', signal: controller.signal })

    expect(interrupted).toEqual([{ sessionID: 'sess-existing', resume: false }])
    expect(result.status).toBe('interrupted')
  })

  test('interrupts server on client timeout and resyncs full history after SSE drop', async () => {
    const store = new MemoryThreadStore()
    const thread = await store.insert({
      botId: 55,
      chatId: 77,
      messageThreadId: 11,
      kind: 'dynamic',
      title: 'Drop test',
      profile: 'dynamic',
      workspacePath: '/w/55/77/11',
      opencodeSessionId: 'sess-drop',
      shouldRename: false,
    })

    let releaseWait = () => {}
    const waitGate = new Promise<void>((resolve) => { releaseWait = resolve })
    const dropClient = createFakeClient({
      onWait: async () => { await waitGate },
      events: async function* () {
        yield { id: 'e0', created: 1, type: 'server.connected', data: {} }
        setTimeout(() => { releaseWait() }, 10)
        throw new Error('SSE stream dropped')
      },
      pages: [
        {
          data: [
            { id: 'msg-idle', type: 'idle', time: { created: 4 }, outcome: 'succeeded' },
            { id: 'msg-asst', type: 'assistant', time: { created: 3 }, agent: 'build', model: { id: 'm', providerID: 'p' }, content: [{ type: 'text', text: 'Synced from history' }] },
            { id: 'msg-user-2', type: 'user', time: { created: 2 }, text: 'hi' },
          ],
          next: null,
        },
      ],
    })

    const dropBridge = new OpenCodeBridge({
      client: dropClient,
      store,
      config: { baseUrl: 'http://127.0.0.1:4097', timeoutMs: 5_000, reconnectMs: 50 },
      systemInstructions: 'Be concise.',
    })
    const dropResult = await dropBridge.runPrompt({ thread: { ...thread }, text: 'hi' })
    expect(dropResult).toEqual({ sessionId: 'sess-drop', status: 'succeeded', text: 'Synced from history' })

    const interrupted: unknown[] = []
    const timeoutClient = createFakeClient({
      onInterrupt: (input) => { interrupted.push(input) },
      onWait: async (signal) => {
        await new Promise<void>((resolve) => {
          signal?.addEventListener('abort', () => resolve(), { once: true })
        })
      },
    })
    const timeoutBridge = new OpenCodeBridge({
      client: timeoutClient,
      store,
      config: { baseUrl: 'http://127.0.0.1:4097', timeoutMs: 20, reconnectMs: 10 },
      systemInstructions: 'Be concise.',
    })
    const timeoutResult = await timeoutBridge.runPrompt({ thread: { ...thread }, text: 'slow' })
    expect(interrupted).toEqual([{ sessionID: 'sess-drop', resume: false }])
    expect(timeoutResult.status).toBe('failed')
    expect(timeoutResult.errorMessage).toContain('timed out')
  })

  test('preserves existing session model on restart and supports switchThreadModel and setDefaultModel', async () => {
    const store = new MemoryThreadStore()
    const switched: unknown[] = []
    const created: unknown[] = []
    const client = createFakeClient({
      onCreate: (input) => { created.push(input) },
      onSwitchModel: (input) => { switched.push(input) },
      pages: [
        {
          data: [
            { id: 'msg-idle', type: 'idle', time: { created: 4 }, outcome: 'succeeded' },
            { id: 'msg-asst', type: 'assistant', time: { created: 3 }, agent: 'build', model: { id: 'm', providerID: 'p' }, content: [{ type: 'text', text: 'OK' }] },
            { id: 'msg-user-2', type: 'user', time: { created: 2 }, text: 'hi' },
          ],
          next: null,
        },
      ],
    })
    const bridge = new OpenCodeBridge({
      client,
      store,
      config: { baseUrl: 'http://127.0.0.1:4097', model: { providerID: 'opencode', id: 'old-default' }, timeoutMs: 5_000, reconnectMs: 50 },
      systemInstructions: 'Be concise.',
    })

    const existingThread = await store.insert({
      botId: 55,
      chatId: 77,
      messageThreadId: 20,
      kind: 'dynamic',
      title: 'Existing',
      profile: 'dynamic',
      workspacePath: '/w/55/77/20',
      opencodeSessionId: 'sess-existing',
      shouldRename: false,
    })
    await bridge.runPrompt({ thread: { ...existingThread }, text: 'hi' })
    expect(switched).toEqual([])

    const sessionId = await bridge.switchThreadModel({ ...existingThread }, { providerID: 'openrouter', id: 'anthropic/claude-sonnet-4' })
    expect(sessionId).toBe('sess-existing')
    expect(switched).toEqual([{ sessionID: 'sess-existing', model: { providerID: 'openrouter', id: 'anthropic/claude-sonnet-4' } }])

    bridge.setDefaultModel({ providerID: 'openrouter', id: 'deepseek/deepseek-chat:free' })
    const newThread = await store.insert({
      botId: 55,
      chatId: 77,
      messageThreadId: 21,
      kind: 'dynamic',
      title: 'Fresh',
      profile: 'dynamic',
      workspacePath: '/w/55/77/21',
      opencodeSessionId: null,
      shouldRename: false,
    })
    await bridge.switchThreadModel(newThread, { providerID: 'openrouter', id: 'my-org/slug' })
    expect(created[0]).toMatchObject({ model: { providerID: 'openrouter', id: 'deepseek/deepseek-chat:free' } })
    expect(switched[1]).toEqual({ sessionID: 'sess-created', model: { providerID: 'openrouter', id: 'deepseek/deepseek-chat:free' } })
    expect(switched[2]).toEqual({ sessionID: 'sess-created', model: { providerID: 'openrouter', id: 'my-org/slug' } })
  })

  test('renews wait across slices and retries transient wait timeouts without interrupting session', async () => {
    const store = new MemoryThreadStore()
    const thread = await store.insert({
      botId: 55,
      chatId: 77,
      messageThreadId: 22,
      kind: 'dynamic',
      title: 'Long wait',
      profile: 'dynamic',
      workspacePath: '/w/55/77/22',
      opencodeSessionId: 'sess-long',
      shouldRename: false,
    })

    const interrupted: unknown[] = []
    let waitCalls = 0
    const sliceClient = createFakeClient({
      onInterrupt: (input) => { interrupted.push(input) },
      onWait: async (signal) => {
        waitCalls += 1
        if (waitCalls < 3) {
          await new Promise<void>((resolve) => {
            if (signal?.aborted) { resolve(); return }
            signal?.addEventListener('abort', () => resolve(), { once: true })
          })
          return
        }
        await new Promise((resolve) => setTimeout(resolve, 5))
      },
      pages: [
        {
          data: [
            { id: 'msg-idle', type: 'idle', time: { created: 4 }, outcome: 'succeeded' },
            { id: 'msg-asst', type: 'assistant', time: { created: 3 }, agent: 'build', model: { id: 'm', providerID: 'p' }, content: [{ type: 'text', text: 'Done after slices' }] },
            { id: 'msg-user-2', type: 'user', time: { created: 2 }, text: 'build scene' },
          ],
          next: null,
        },
      ],
    })
    const sliceBridge = new OpenCodeBridge({
      client: sliceClient,
      store,
      config: { baseUrl: 'http://127.0.0.1:4097', timeoutMs: 5_000, reconnectMs: 50 },
      waitSliceMs: 20,
      systemInstructions: 'Be concise.',
    })
    const sliceResult = await sliceBridge.runPrompt({ thread: { ...thread }, text: 'build scene' })
    expect(waitCalls).toBe(3)
    expect(interrupted).toEqual([])
    expect(sliceResult).toEqual({ sessionId: 'sess-long', status: 'succeeded', text: 'Done after slices' })

    let retryCalls = 0
    const retryInterrupted: unknown[] = []
    const retryClient = createFakeClient({
      onInterrupt: (input) => { retryInterrupted.push(input) },
      onWait: async () => {
        retryCalls += 1
        if (retryCalls === 1) throw new Error('Transport: The operation timed out.')
      },
      pages: [
        {
          data: [
            { id: 'msg-idle', type: 'idle', time: { created: 4 }, outcome: 'succeeded' },
            { id: 'msg-asst', type: 'assistant', time: { created: 3 }, agent: 'build', model: { id: 'm', providerID: 'p' }, content: [{ type: 'text', text: 'Recovered reply' }] },
            { id: 'msg-user-2', type: 'user', time: { created: 2 }, text: 'retry' },
          ],
          next: null,
        },
      ],
    })
    const retryBridge = new OpenCodeBridge({
      client: retryClient,
      store,
      config: { baseUrl: 'http://127.0.0.1:4097', timeoutMs: 5_000, reconnectMs: 50 },
      waitSliceMs: 200,
      systemInstructions: 'Be concise.',
    })
    const retryResult = await retryBridge.runPrompt({ thread: { ...thread }, text: 'retry' })
    expect(retryCalls).toBe(2)
    expect(retryInterrupted).toEqual([])
    expect(retryResult).toEqual({ sessionId: 'sess-long', status: 'succeeded', text: 'Recovered reply' })
  })

  test('retries transient ECONNREFUSED on prompt and wait, fails immediately on non-transient errors', async () => {
    const store = new MemoryThreadStore()
    const thread = await store.insert({
      botId: 55,
      chatId: 77,
      messageThreadId: 23,
      kind: 'dynamic',
      title: 'Reconnect test',
      profile: 'dynamic',
      workspacePath: '/w/55/77/23',
      opencodeSessionId: 'sess-reconn',
      shouldRename: false,
    })

    let promptAttempts = 0
    let waitAttempts = 0
    const baseClient = createFakeClient({
      onWait: async () => {
        waitAttempts += 1
        if (waitAttempts === 1) throw new Error('Transport: ECONNREFUSED: Unable to connect. Is the computer able to access the url?')
      },
      pages: [
        {
          data: [
            { id: 'msg-idle', type: 'idle', time: { created: 4 }, outcome: 'succeeded' },
            { id: 'msg-asst', type: 'assistant', time: { created: 3 }, agent: 'build', model: { id: 'm', providerID: 'p' }, content: [{ type: 'text', text: 'Back online' }] },
            { id: 'msg-user-2', type: 'user', time: { created: 2 }, text: 'hi' },
          ],
          next: null,
        },
      ],
    })
    const origPrompt = baseClient.session.prompt
    baseClient.session.prompt = async (input) => {
      promptAttempts += 1
      if (promptAttempts <= 2) throw new Error('Transport: ECONNREFUSED: Unable to connect. Is the computer able to access the url?')
      return origPrompt(input)
    }

    const bridge = new OpenCodeBridge({
      client: baseClient,
      store,
      config: { baseUrl: 'http://127.0.0.1:4097', timeoutMs: 5_000, reconnectMs: 10 },
      retryBaseDelayMs: 5,
      systemInstructions: 'Be concise.',
    })
    const result = await bridge.runPrompt({ thread: { ...thread }, text: 'hi' })
    expect(promptAttempts).toBe(3)
    expect(waitAttempts).toBe(2)
    expect(result).toEqual({ sessionId: 'sess-reconn', status: 'succeeded', text: 'Back online' })

    let fatalAttempts = 0
    const fatalClient = createFakeClient()
    fatalClient.session.prompt = async () => {
      fatalAttempts += 1
      throw new Error('HTTP 400: Invalid model schema')
    }
    const fatalBridge = new OpenCodeBridge({
      client: fatalClient,
      store,
      config: { baseUrl: 'http://127.0.0.1:4097', timeoutMs: 5_000, reconnectMs: 10 },
      retryBaseDelayMs: 5,
      systemInstructions: 'Be concise.',
    })
    await expect(fatalBridge.runPrompt({ thread: { ...thread }, text: 'bad' })).rejects.toThrow('HTTP 400')
    expect(fatalAttempts).toBe(1)
  })
})
