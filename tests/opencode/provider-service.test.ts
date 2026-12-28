import { describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { OpenCodeProviderService } from '@/opencode/providers'
import type { IOpenCodeAdminClient } from '@/opencode/providers'
import type { IThread } from '@/threads/thread-types'

function makeAdminClient(overrides: Partial<IOpenCodeAdminClient> = {}): { client: IOpenCodeAdminClient; reloads: number } {
  const state = { reloads: 0 }
  const client: IOpenCodeAdminClient = {
    integration: {
      list: async () => ({
        location: { id: 'loc-1', directory: '/w' },
        data: [
          {
            id: 'openrouter',
            name: 'OpenRouter',
            methods: [{ type: 'key', label: 'API Key' }],
            connections: [{ type: 'credential', id: 'cred-1', label: 'Main', method: 'key' }],
          },
          {
            id: 'anthropic',
            name: 'Anthropic',
            methods: [{ type: 'key', label: 'API Key' }, { id: 'claude-pro', type: 'oauth', label: 'Claude Pro' }],
            connections: [],
          },
        ],
      }),
      get: async () => { throw new Error('unused') },
      connect: {
        key: async () => {},
        external: async () => {},
      },
      oauth: {
        connect: async () => ({
          location: { id: 'loc-1', directory: '/w' },
          data: {
            attemptID: 'att-1',
            url: 'https://auth.example.com',
            instructions: 'Paste code',
            mode: 'code',
            paste: true,
            time: { created: 1, expires: 2 },
          },
        }),
        status: async () => ({ location: { id: 'loc-1', directory: '/w' }, data: { status: 'complete', time: { created: 1, expires: 2 } } }),
        complete: async () => {},
        cancel: async () => {},
      },
    },
    credential: {
      list: async () => [
        { id: 'cred-1', integrationID: 'openrouter', label: 'Main', active: true, value: { type: 'key', key: 'sk-1' } },
      ],
      create: async () => { throw new Error('unused') },
      activate: async () => {},
      remove: async () => {},
    },
    provider: {
      list: async () => ({
        location: { id: 'loc-1', directory: '/w' },
        data: [
          { id: 'openrouter', name: 'OpenRouter', activation: 'enabled', integrationID: 'openrouter', package: '@ai-sdk/openrouter' },
        ],
      }),
      get: async () => { throw new Error('unused') },
    },
    model: {
      list: async () => ({
        location: { id: 'loc-1', directory: '/w' },
        data: [
          {
            id: 'openrouter/deepseek/deepseek-chat',
            modelID: 'deepseek/deepseek-chat',
            providerID: 'openrouter',
            name: 'DeepSeek Chat',
            capabilities: { tools: true, input: ['text'], output: ['text'] },
            variants: [],
            time: { released: 1 },
            cost: [],
            status: 'active',
            enabled: true,
            limit: { context: 64_000, output: 8_192 },
          },
          {
            id: 'anthropic/claude-sonnet-4',
            modelID: 'claude-sonnet-4',
            providerID: 'anthropic',
            name: 'Claude Sonnet 4',
            capabilities: { tools: true, input: ['text'], output: ['text'] },
            variants: [],
            time: { released: 1 },
            cost: [],
            status: 'active',
            enabled: false,
            limit: { context: 200_000, output: 16_384 },
          },
        ],
      }),
      default: async () => ({ location: { id: 'loc-1', directory: '/w' }, data: null }),
    },
    location: {
      reload: async () => { state.reloads += 1 },
    },
    ...overrides,
  }
  return { client, get reloads() { return state.reloads } }
}

describe('OpenCodeProviderService', () => {
  test('lists integrations, providers, filtered models, and scrubs secret on key failure', async () => {
    const tracker = makeAdminClient({
      integration: {
        ...makeAdminClient().client.integration,
        connect: {
          key: async (input) => {
            if (input.key === 'bad-secret-key') throw new Error('Rejected key bad-secret-key by upstream')
          },
          external: async () => {},
        },
      },
    })
    const service = new OpenCodeProviderService({ client: tracker.client })
    const integrations = await service.listIntegrations()
    expect(integrations).toHaveLength(2)
    expect(integrations[1]?.oauthMethods).toEqual([{ id: 'claude-pro', label: 'Claude Pro' }])

    const models = await service.listModels({ query: 'claude' })
    expect(models.map((item) => item.modelId)).toEqual(['claude-sonnet-4'])

    await service.connectApiKey('openrouter', 'sk-or-good')
    expect(tracker.reloads).toBe(1)

    await expect(service.connectApiKey('openrouter', 'bad-secret-key')).rejects.toThrow('[REDACTED]')
  })

  test('writes custom OpenRouter slug to configPath, reloads server, and switches thread/default model', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-provider-svc-'))
    try {
      const configPath = join(dir, 'opencode.json')
      const tracker = makeAdminClient()
      const defaults: unknown[] = []
      const switched: unknown[] = []
      const service = new OpenCodeProviderService({
        client: tracker.client,
        configPath,
        isClone: true,
        onDefaultModelChanged: (model) => { defaults.push(model) },
        switchThreadModel: async (_thread, model) => {
          switched.push(model)
          return 'sess-1'
        },
      })

      await service.addCustomProvider({ id: 'proxy', baseUrl: 'https://proxy.example.com/v1', apiKey: 'sk-proxy' })
      await service.addCustomModel({ providerId: 'openrouter', modelId: 'custom/slug-v1:free', name: 'My Slug' })
      await service.setDefaultModel({ providerID: 'openrouter', id: 'custom/slug-v1:free' })

      const thread: IThread = {
        id: 1, botId: 55, chatId: 77, messageThreadId: 101, kind: 'dynamic',
        title: 'Test', profile: 'dynamic', workspacePath: '/w', opencodeSessionId: 'sess-1', shouldRename: false,
      }
      await service.selectModelForThread(thread, { providerID: 'proxy', id: 'm1' })

      expect(tracker.reloads).toBe(3)
      expect(defaults).toEqual([{ providerID: 'openrouter', id: 'custom/slug-v1:free' }])
      expect(switched).toEqual([{ providerID: 'proxy', id: 'm1' }])
      const saved = JSON.parse(readFileSync(configPath, 'utf8')) as { model: string; providers: Record<string, unknown> }
      expect(saved.model).toBe('openrouter/custom/slug-v1:free')
      expect(saved.providers.openrouter).toBeDefined()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('fails closed with env hint when configPath is missing for custom config mutations', async () => {
    const { client } = makeAdminClient()
    const service = new OpenCodeProviderService({ client, isClone: true })
    await expect(service.addCustomModel({ providerId: 'openrouter', modelId: 'a/b' })).rejects.toThrow('TEST_OPENCODE_CONFIG_PATH')
  })

  test('detects active session model input capabilities for audio/image/pdf and handles unknown models', async () => {
    const thread: IThread = {
      id: 1, botId: 55, chatId: 77, messageThreadId: 101, kind: 'dynamic',
      title: 'Voice', profile: 'dynamic', workspacePath: '/w', opencodeSessionId: 'sess-1', shouldRename: false,
    }
    let activeModel = { providerID: 'google', id: 'gemini-2.5-flash' }
    const { client } = makeAdminClient({
      session: {
        get: async () => ({
          id: 'sess-1', projectID: 'p', location: { directory: '/w' }, model: activeModel,
          cost: 0, tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }, time: { created: 1, updated: 1 },
        }),
      },
      model: {
        list: async () => ({
          location: { id: 'loc-1', directory: '/w' },
          data: [
            {
              id: 'google/gemini-2.5-flash', modelID: 'gemini-2.5-flash', providerID: 'google', name: 'Gemini',
              capabilities: { tools: true, input: ['text', 'image', 'pdf', 'audio'], output: ['text'] },
              variants: [], time: { released: 1 }, cost: [], status: 'active', enabled: true, limit: { context: 1_000_000, output: 8_192 },
            },
            {
              id: 'anthropic/claude-sonnet-4', modelID: 'claude-sonnet-4', providerID: 'anthropic', name: 'Claude',
              capabilities: { tools: true, input: ['text', 'image'], output: ['text'] },
              variants: [], time: { released: 1 }, cost: [], status: 'active', enabled: true, limit: { context: 200_000, output: 8_192 },
            },
          ],
        }),
        default: async () => ({ location: { id: 'loc-1', directory: '/w' }, data: null }),
      },
    })
    const service = new OpenCodeProviderService({ client })

    expect(await service.getThreadInputCapabilities(thread)).toEqual({
      modelRef: 'google/gemini-2.5-flash', supportsImage: true, supportsPdf: true, supportsAudio: true, isKnown: true,
    })

    activeModel = { providerID: 'anthropic', id: 'claude-sonnet-4' }
    expect(await service.getThreadInputCapabilities(thread)).toEqual({
      modelRef: 'anthropic/claude-sonnet-4', supportsImage: true, supportsPdf: false, supportsAudio: false, isKnown: true,
    })

    activeModel = { providerID: 'custom', id: 'unknown-slug' }
    expect(await service.getThreadInputCapabilities(thread)).toEqual({
      modelRef: 'custom/unknown-slug', supportsImage: true, supportsPdf: true, supportsAudio: false, isKnown: false,
    })
  })
})
