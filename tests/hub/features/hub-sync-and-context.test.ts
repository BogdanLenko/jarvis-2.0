import { describe, expect, test } from 'bun:test'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHubServer } from '@/hub'
import { buildHubContextSnapshot, UI_COMMAND_FILE, UI_CONTEXT_FILE } from '@/hub/sync'
import type { IOpenCodeRawClient } from '@/opencode/client/opencode-types'
import { OpenCodeBridge } from '@/opencode/runner'

async function readSseEvent(
  reader: { read(): Promise<{ done: boolean; value?: Uint8Array }> },
  predicate: (raw: string) => boolean,
  timeoutMs = 2500,
): Promise<string> {
  const decoder = new TextDecoder()
  let buffer = ''
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const remaining = Math.max(50, deadline - Date.now())
    const chunk = await Promise.race([
      reader.read(),
      new Promise<{ done: true; value: undefined }>((resolve) => {
        setTimeout(() => resolve({ done: true, value: undefined }), remaining)
      }),
    ])
    if (chunk.value) {
      buffer += decoder.decode(chunk.value, { stream: true })
      const blocks = buffer.split('\n\n')
      buffer = blocks.pop() ?? ''
      for (const block of blocks) {
        if (predicate(block)) return block
      }
    }
    if (chunk.done) break
  }
  throw new Error(`Timed out waiting for SSE event. Remaining buffer: ${buffer}`)
}

describe('Hub live sync, UI context & OpenCode dynamic instructions', () => {
  test('persists UI context, builds concise snapshot, and streams fs.watch + one-shot .ui-command.json over SSE', async () => {
    const workspacesDir = await mkdtemp(join(tmpdir(), 'hub-sync-test-'))
    const webDistDir = join(workspacesDir, 'dist')
    await mkdir(webDistDir, { recursive: true })
    const server = createHubServer({
      config: {
        enabled: true,
        host: '127.0.0.1',
        port: 0,
        workspacesDir,
        webDistDir,
        devLocalOnly: true,
        timezone: 'UTC',
        skillsDir: join(workspacesDir, 'skills'),
      },
    })

    const abort = new AbortController()
    try {
      const ctxRes = await fetch(`${server.url}/api/hub/context`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          activeTab: 'lab',
          activeProject: 'blackburn-pendulum',
          activeFilePath: 'pendulum.scene',
          activeFileKind: 'scene',
          activeBoardId: 'main',
          activeStudyDeck: 'Physics',
        }),
      })
      expect(ctxRes.status).toBe(200)

      const getCtx = await fetch(`${server.url}/api/hub/context`)
      const getCtxJson = (await getCtx.json()) as { context: { activeFilePath: string; activeStudyDeck: string } }
      expect(getCtxJson.context.activeFilePath).toBe('pendulum.scene')
      expect(getCtxJson.context.activeStudyDeck).toBe('Physics')

      const hubDir = join(workspacesDir, 'hub')
      const onDiskCtx = JSON.parse(await readFile(join(hubDir, UI_CONTEXT_FILE), 'utf8')) as { activeTab: string }
      expect(onDiskCtx.activeTab).toBe('lab')

      await mkdir(join(hubDir, 'projects', 'demo-proj'), { recursive: true })
      await writeFile(join(hubDir, 'projects', 'demo-proj', 'project.json'), JSON.stringify({ name: 'Demo Lab' }))
      await writeFile(join(hubDir, 'boards.json'), JSON.stringify({
        activeBoardId: 'main',
        boards: [{ id: 'main', name: 'Main Board', nodes: [{ id: 'n1' }], edges: [], updatedAt: new Date().toISOString() }],
      }))
      await writeFile(join(hubDir, 'study.json'), JSON.stringify({
        decks: [{ id: 'd1', name: 'Quantum', description: '', accent: 'slate', createdAt: new Date().toISOString() }],
        cards: [{ id: 'c1', deck: 'Quantum', front: 'Q', back: 'A', intervalDays: 1, ease: 2.5, dueAt: '', reps: 0 }],
        quizzes: [],
        updatedAt: new Date().toISOString(),
      }))

      const snapshot = await buildHubContextSnapshot({ workspacesDir, uiContext: server.getUiContext() })
      expect(snapshot).toContain('LIVE SCIENTIFIC WORKSPACE HUB CONTEXT')
      expect(snapshot).toContain('pendulum.scene')
      expect(snapshot).toContain('Demo Lab')
      expect(snapshot).toContain('Main Board')
      expect(snapshot).toContain('Quantum')
      expect(snapshot).toContain(UI_COMMAND_FILE)

      const sseRes = await fetch(`${server.url}/api/events`, { signal: abort.signal })
      expect(sseRes.status).toBe(200)
      expect(sseRes.headers.get('content-type')).toContain('text/event-stream')
      const reader = sseRes.body!.getReader()

      const readyEvent = await readSseEvent(reader, (block) => block.includes('event: ready'))
      expect(readyEvent).toContain('{"ok":true}')

      await writeFile(join(hubDir, 'projects', 'demo-proj', 'notes.md'), '# Updated by Jarvis\n')
      const fileEvent = await readSseEvent(reader, (block) => block.includes('"topic":"files"'))
      expect(fileEvent).toContain('"project":"demo-proj"')

      await writeFile(join(hubDir, 'boards.json'), JSON.stringify({ activeBoardId: 'main', boards: [] }))
      const boardEvent = await readSseEvent(reader, (block) => block.includes('"topic":"board"'))
      expect(boardEvent).toContain('"topic":"board"')

      const cmdPath = join(hubDir, UI_COMMAND_FILE)
      await writeFile(cmdPath, JSON.stringify({
        action: 'open-file',
        project: 'demo-proj',
        path: 'notes.md',
        message: 'Opened notes.md',
        tone: 'success',
      }))
      const cmdEvent = await readSseEvent(reader, (block) => block.includes('"topic":"ui-command"'))
      expect(cmdEvent).toContain('"action":"open-file"')
      expect(cmdEvent).toContain('"notes.md"')

      await expect(access(cmdPath)).rejects.toThrow()
      reader.releaseLock()
    } finally {
      abort.abort()
      server.stop()
      await rm(workspacesDir, { recursive: true, force: true })
    }
  })

  test('OpenCodeBridge updates jarvis-hub-context instruction entry dynamically before prompt', async () => {
    const putCalls: Array<{ key: string; value: string }> = []
    const client = {
      session: {
        create: async () => ({ id: 'sess-1' }),
        prompt: async () => ({ id: 'msg-1' }),
        switchModel: async () => ({}),
        switchAgent: async () => ({}),
        interrupt: async () => ({}),
      },
      message: {
        list: async () => ({
          data: [
            { id: 'msg-2', type: 'assistant', content: [{ type: 'text', text: 'ok' }] },
            { id: 'msg-1', type: 'user', content: [{ type: 'text', text: 'hello' }] },
          ],
          cursor: { next: null },
        }),
      },
      event: {
        subscribe: () => (async function* () {
          yield { type: 'server.connected', data: {} }
          yield { type: 'session.execution.succeeded', data: { sessionID: 'sess-1' } }
        })(),
      },
      experimental: {
        session: {
          wait: async () => ({}),
          instructions: {
            entry: {
              put: async (input: { sessionID: string; key: string; value: string }) => {
                putCalls.push({ key: input.key, value: input.value })
              },
            },
          },
        },
      },
    } as unknown as IOpenCodeRawClient

    const bridge = new OpenCodeBridge({
      client,
      store: { setSessionId: async () => {} },
      config: { baseUrl: 'http://127.0.0.1:4097', timeoutMs: 3000, reconnectMs: 50 },
      systemInstructions: 'base-instructions',
      getDynamicInstructions: async () => 'dynamic-hub-state',
    })

    await bridge.runPrompt({
      thread: {
        id: 1,
        botId: 1,
        chatId: 1,
        messageThreadId: null,
        title: 'Main',
        kind: 'general',
        profile: 'default',
        workspacePath: '/tmp',
        opencodeSessionId: 'sess-1',
        shouldRename: false,
      },
      text: 'hello',
    })

    expect(putCalls).toEqual([
      { key: 'jarvis-telegram', value: 'base-instructions' },
      { key: 'jarvis-hub-context', value: 'dynamic-hub-state' },
    ])
  })
})
