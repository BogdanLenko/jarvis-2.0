import { afterEach, describe, expect, it } from 'bun:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAcpUpdateHandler, type IAcpPromptBlock, type IAcpRawClient } from '@/antigravity/acp'
import { AntigravityBridge, AntigravityContextService, AntigravityProviderService } from '@/antigravity/bridge'
import { loadConfig } from '@/config/load-config'
import { syncJarvisSkills } from '@/opencode/sync-skills'
import type { IThread } from '@/threads/thread-types'

let tempRoot = ''
afterEach(async () => {
  if (tempRoot) { await rm(tempRoot, { recursive: true, force: true }); tempRoot = '' }
})

function makeThread(workspacePath: string, sessionId: string | null = null): IThread {
  return { id: 1, botId: 100, chatId: 200, messageThreadId: 5, kind: 'dynamic', title: 'Test', profile: 'default', workspacePath, opencodeSessionId: sessionId, shouldRename: false }
}

function makeFakeAcpClient(options: { failResume?: boolean; replyChunks?: string[]; onPrompt?: (blocks: IAcpPromptBlock[]) => void } = {}) {
  const calls: string[] = []; const savedSessions: string[] = []; let capturedPrompt: IAcpPromptBlock[] = []
  let cancelCount = 0; let lastModel = ''
  const client: IAcpRawClient = {
    initialize: async () => { calls.push('init') },
    newSession: async (params) => {
      calls.push(`new:${params.systemPromptAppend ? 'append' : 'plain'}`)
      return {
        sessionId: 'agy-sess-1',
        models: { currentModelId: 'gemini-4-neon-high', availableModels: [{ modelId: 'gemini-4-neon-high', name: 'Gemini Neon (High)' }, { modelId: 'gemini-4-hydrogen-medium', name: 'Gemini Hydrogen (Medium)' }] },
        _meta: { antigravity: { tier: { name: 'Google AI Pro', id: 'g1-pro-tier' } } },
      }
    },
    resumeSession: async (params) => {
      calls.push(`resume:${params.sessionId}`)
      if (options.failResume) throw new Error('session not found')
    },
    closeSession: async (sessionId) => { calls.push(`close:${sessionId}`) },
    setModel: async (_sessionId, modelId) => { lastModel = modelId; calls.push(`model:${modelId}`) },
    prompt: async (_sessionId, blocks, onUpdate, signal) => {
      capturedPrompt = blocks; options.onPrompt?.(blocks)
      if (signal) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 1)
          signal.addEventListener('abort', () => { clearTimeout(timer); cancelCount += 1; resolve() }, { once: true })
        })
        if (signal.aborted) return { stopReason: 'cancelled' }
      }
      onUpdate({ sessionUpdate: 'agent_thought_chunk' })
      onUpdate({ sessionUpdate: 'tool_call', title: 'run_command' })
      for (const chunk of options.replyChunks ?? ['Привет, ', 'мир!']) {
        onUpdate({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: chunk } })
      }
      onUpdate({ sessionUpdate: 'usage_update', used: 1200, size: 1048576, _meta: { antigravity: { turnUsage: { inputTokens: 1000, outputTokens: 200, totalTokens: 1200 } } } })
      return { stopReason: 'end_turn', usage: { inputTokens: 1000, outputTokens: 200, totalTokens: 1200 } }
    },
    cancel: async () => { cancelCount += 1 },
    dispose: () => { calls.push('dispose') },
  }
  return { client, calls, savedSessions, getPrompt: () => capturedPrompt, getLastModel: () => lastModel, getCancelCount: () => cancelCount }
}

describe('Google Antigravity ACP integration', () => {
  it('streams thinking, tool statuses, text chunks, and usage from ACP updates', () => {
    const statuses: string[] = []; const texts: string[] = []; const usages: number[] = []
    const handler = createAcpUpdateHandler({
      onThinking: (status) => statuses.push(status),
      onText: (text) => texts.push(text),
      onUsage: (usage) => usages.push(usage.used),
    })
    handler.handle({ sessionUpdate: 'agent_thought_chunk' })
    handler.handle({ sessionUpdate: 'agent_thought_chunk' })
    handler.handle({ sessionUpdate: 'tool_call', title: 'read_file' })
    handler.handle({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'One ' } })
    handler.handle({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'two' } })
    handler.handle({ sessionUpdate: 'usage_update', used: 420, size: 1048576 })
    expect(statuses).toEqual(['Думаю...', 'Читаю файл...'])
    expect(texts).toEqual(['One ', 'One two'])
    expect(handler.getText()).toBe('One two')
    expect(usages).toEqual([420])
  })

  it('creates session with systemPrompt.append, embeds image attachment, sets model, and migrates stale session IDs', async () => {
    tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-agy-'))
    const imgPath = join(tempRoot, 'shot.png')
    await writeFile(imgPath, Buffer.from([137, 80, 78, 71]))
    const fake = makeFakeAcpClient({ failResume: true })
    let persistedId: string | null = null
    const bridge = new AntigravityBridge({
      client: fake.client,
      store: { setSessionId: async (_id, sessionId) => { persistedId = sessionId } },
      config: { binary: 'agy', model: 'gemini-4-hydrogen-medium', timeoutMs: 5000, extraDirs: [join(tempRoot, 'hub')], sandbox: false },
      systemInstructions: 'Be Jarvis',
      settingsFilePath: join(tempRoot, 'antigravity-settings.json'),
      getDynamicInstructions: async () => 'Hub: active project kepler',
    })
    const thread = makeThread(tempRoot, 'legacy-opencode-id')
    const result = await bridge.runPrompt({ thread, text: 'Inspect this', attachments: [{ uri: `file://${imgPath}`, name: 'shot.png' }] })
    expect(result.status).toBe('succeeded')
    expect(result.text).toBe('Привет, мир!')
    expect(persistedId).toBe('agy-sess-1')
    expect(fake.calls).toContain('resume:legacy-opencode-id')
    expect(fake.calls).toContain('new:append')
    expect(fake.getLastModel()).toBe('gemini-4-hydrogen-medium')
    expect(fake.getPrompt().some((block) => block.type === 'text' && block.text.includes('Hub: active project kepler'))).toBe(true)
    expect(fake.getPrompt().some((block) => block.type === 'image' && block.mimeType === 'image/png')).toBe(true)
  })

  it('wires AntigravityProviderService & ContextService with $0 usage and rejects foreign OpenCode models', async () => {
    tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-agy-svc-'))
    const fake = makeFakeAcpClient()
    let storedSession: string | null = null
    const bridge = new AntigravityBridge({
      client: fake.client,
      store: { setSessionId: async (_id, sessionId) => { storedSession = sessionId } },
      config: { binary: 'agy', timeoutMs: 5000, extraDirs: [], sandbox: false },
      systemInstructions: 'Be Jarvis',
      settingsFilePath: join(tempRoot, 'settings.json'),
    })
    const provider = new AntigravityProviderService({ bridge, binary: 'agy', checkAuthStatus: async () => true })
    const context = new AntigravityContextService({ bridge, store: { setSessionId: async (_id, sessionId) => { storedSession = sessionId } } })
    const thread = makeThread(tempRoot)
    await bridge.runPrompt({ thread, text: 'Hi' })
    expect((await provider.listProviders())[0]?.name).toContain('Google AI Pro')
    expect((await provider.listModels({ query: 'hydrogen' })).length).toBe(1)
    await provider.setDefaultModel({ providerID: 'antigravity', id: 'gemini-4-hydrogen-medium' })
    expect((await provider.getDefaultModel())?.modelId).toBe('gemini-4-hydrogen-medium')
    await expect(provider.selectModelForThread(thread, { providerID: 'openrouter', id: 'foo/bar' })).rejects.toThrow()
    const usage = await context.getUsage(thread)
    expect(usage?.sessionCostUsd).toBe(0)
    expect(usage?.contextTokens).toBe(1200)
    expect(await context.resetThreadSession(thread)).toBe(true)
    expect(storedSession).toBeNull()
  })

  it('loads AGENT_BACKEND=antigravity config and mirrors jarvis skills into .agents/skills', async () => {
    tempRoot = await mkdtemp(join(tmpdir(), 'jarvis-agy-cfg-'))
    const cfg = loadConfig({
      TELEGRAM_BOT_API_KEY: '123:abc', ALLOWED_USER_ID: '42',
      DATABASE_PATH: join(tempRoot, 'jarvis.db'), WORKSPACES_DIR: join(tempRoot, 'ws'),
      AGENT_BACKEND: 'antigravity', ANTIGRAVITY_MODEL: 'gemini-4-neon-high',
    }, tempRoot)
    expect(cfg.agentBackend).toBe('antigravity')
    expect(cfg.antigravity.model).toBe('gemini-4-neon-high')
    const synced = await syncJarvisSkills(process.cwd(), join(tempRoot, 'ws'))
    expect(synced.length).toBeGreaterThan(0)
    const mirror = await readFile(join(tempRoot, 'ws', '.agents', 'skills', synced[0]!, 'SKILL.md'), 'utf8')
    expect(mirror.length).toBeGreaterThan(20)
  })
})
