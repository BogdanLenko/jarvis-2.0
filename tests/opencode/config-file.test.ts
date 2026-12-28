import { describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  removeCustomModel,
  setDefaultModelInConfig,
  upsertCustomModel,
  upsertCustomProvider,
} from '@/opencode/providers/config'

describe('opencode-config-file', () => {
  test('creates opencode.json with custom OpenRouter slugs and preserves existing settings', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-opencode-cfg-'))
    try {
      const configPath = join(dir, 'nested', 'opencode.json')
      await upsertCustomModel(configPath, {
        providerId: 'openrouter',
        modelId: '~anthropic/claude-sonnet-4:free',
        name: 'Claude Custom',
      })
      const first = JSON.parse(readFileSync(configPath, 'utf8')) as Record<string, unknown>
      expect(first.$schema).toBe('https://opencode.ai/config.json')
      expect((first.providers as Record<string, unknown>).openrouter).toEqual({
        models: {
          '~anthropic/claude-sonnet-4:free': {
            modelID: '~anthropic/claude-sonnet-4:free',
            name: 'Claude Custom',
          },
        },
      })
      const mode = statSync(configPath).mode & 0o777
      expect(mode).toBe(0o600)

      await upsertCustomModel(configPath, {
        providerId: 'openrouter',
        modelId: 'my-org/custom-slug',
      })
      const second = JSON.parse(readFileSync(configPath, 'utf8')) as {
        providers: { openrouter: { models: Record<string, unknown> } }
      }
      expect(Object.keys(second.providers.openrouter.models)).toEqual([
        '~anthropic/claude-sonnet-4:free',
        'my-org/custom-slug',
      ])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('upserts custom OpenAI-compatible provider, removes models, and sets default model', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-opencode-cfg-'))
    try {
      const configPath = join(dir, 'opencode.json')
      writeFileSync(configPath, JSON.stringify({ timezone: 'Europe/Berlin', providers: { keep: { name: 'Keep' } } }))
      await upsertCustomProvider(configPath, {
        id: 'local-vllm',
        name: 'Local vLLM',
        baseUrl: 'http://127.0.0.1:8000/v1/',
        apiKey: 'secret-token',
      })
      await upsertCustomModel(configPath, {
        providerId: 'local-vllm',
        modelId: 'qwen/qwen3-coder',
      })
      await setDefaultModelInConfig(configPath, 'local-vllm', 'qwen/qwen3-coder')

      const updated = JSON.parse(readFileSync(configPath, 'utf8')) as Record<string, unknown>
      expect(updated.timezone).toBe('Europe/Berlin')
      expect(updated.model).toBe('local-vllm/qwen/qwen3-coder')
      expect((updated.providers as Record<string, unknown>).keep).toEqual({ name: 'Keep' })
      expect((updated.providers as Record<string, unknown>)['local-vllm']).toEqual({
        name: 'Local vLLM',
        package: '@ai-sdk/openai-compatible',
        settings: { baseURL: 'http://127.0.0.1:8000/v1', apiKey: 'secret-token' },
        models: {
          'qwen/qwen3-coder': {
            modelID: 'qwen/qwen3-coder',
            name: 'qwen/qwen3-coder',
          },
        },
      })

      expect(await removeCustomModel(configPath, 'local-vllm', 'qwen/qwen3-coder')).toBe(true)
      expect(await removeCustomModel(configPath, 'local-vllm', 'missing')).toBe(false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('rejects symlink paths, invalid provider/model IDs, and non-http URLs', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jarvis-opencode-cfg-'))
    try {
      const target = join(dir, 'real.json')
      const link = join(dir, 'link.json')
      writeFileSync(target, '{}')
      symlinkSync(target, link)

      await expect(upsertCustomModel(link, { providerId: 'openrouter', modelId: 'a/b' })).rejects.toThrow('symlink')
      await expect(upsertCustomProvider(target, { id: '../bad', baseUrl: 'https://api.example.com/v1' })).rejects.toThrow('provider ID')
      await expect(upsertCustomProvider(target, { id: 'ok', baseUrl: 'file:///etc/passwd' })).rejects.toThrow('http')
      await expect(upsertCustomModel(target, { providerId: 'openrouter', modelId: 'bad slug with space' })).rejects.toThrow('model slug')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
