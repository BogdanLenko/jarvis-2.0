import { describe, expect, test } from 'bun:test'
import { loadConfig } from '@/config/load-config'

const production = {
  BOT_CLONE_MODE: 'false',
  TELEGRAM_BOT_API_KEY: 'production-token',
  ALLOWED_USER_ID: '1234567890123',
  DATABASE_PATH: './data/prod.sqlite',
  WORKSPACES_DIR: './workspaces',
}

const clone = {
  ...production,
  BOT_CLONE_MODE: 'true',
  TEST_TELEGRAM_BOT_API_KEY: 'clone-token',
  TEST_ALLOWED_USER_ID: '1234567890123',
  TEST_DATABASE_PATH: './data/clone.sqlite',
  TEST_WORKSPACES_DIR: './workspaces-test',
}

describe('loadConfig', () => {
  test('selects only clone resources in clone mode', () => {
    const config = loadConfig(clone, '/app')
    expect(config.isClone).toBe(true)
    expect(config.token).toBe('clone-token')
    expect(config.allowedUserId).toBe(1234567890123)
    expect(config.databasePath).toBe('/app/data/clone.sqlite')
    expect(config.workspacesDir).toBe('/app/workspaces-test')
  })

  test('rejects missing test credentials without falling back to production', () => {
    expect(() => loadConfig({ ...clone, TEST_TELEGRAM_BOT_API_KEY: '' }, '/app')).toThrow('TEST_TELEGRAM_BOT_API_KEY')
  })

  test('rejects shared token, database and nested workspaces', () => {
    expect(() => loadConfig({ ...clone, TEST_TELEGRAM_BOT_API_KEY: 'production-token' }, '/app')).toThrow()
    expect(() => loadConfig({ ...clone, TEST_DATABASE_PATH: './data/prod.sqlite' }, '/app')).toThrow()
    expect(() => loadConfig({ ...clone, TEST_WORKSPACES_DIR: './workspaces/clone' }, '/app')).toThrow()
  })

  test('validates the authorized ID and clone flag', () => {
    expect(() => loadConfig({ ...production, ALLOWED_USER_ID: '123abc' }, '/app')).toThrow('ALLOWED_USER_ID')
    expect(() => loadConfig({ ...production, BOT_CLONE_MODE: 'yes' }, '/app')).toThrow('BOT_CLONE_MODE')
  })

  test('accepts the v1 user ID alias for production', () => {
    const config = loadConfig({ ...production, ALLOWED_USER_ID: '', USER_TELEGRAM_ID: '55' }, '/app')
    expect(config.allowedUserId).toBe(55)
  })

  test('loads opencode settings with defaults and enforces clone URL isolation', () => {
    const prodConfig = loadConfig({
      ...production,
      OPEN_CODE_BASE_URL: 'http://127.0.0.1:4096/',
      OPENCODE_MODEL_PROVIDER: 'opencode',
      OPENCODE_MODEL_ID: 'deepseek-v4.1-flash-free',
      OPENCODE_AGENT: 'build',
      OPENCODE_TIMEOUT_MS: '120000',
      OPENCODE_RECONNECT_MS: '1500',
      OPENCODE_SERVER_PASSWORD: 'prod-secret',
    }, '/app')
    expect(prodConfig.opencode).toEqual({
      baseUrl: 'http://127.0.0.1:4096',
      model: { providerID: 'opencode', id: 'deepseek-v4.1-flash-free' },
      agent: 'build',
      timeoutMs: 120_000,
      reconnectMs: 1_500,
      maxContextTokens: 80_000,
      password: 'prod-secret',
    })

    const cloneConfig = loadConfig({
      ...clone,
      OPEN_CODE_BASE_URL: 'http://127.0.0.1:4096',
      OPENCODE_SERVER_PASSWORD: 'prod-secret',
      TEST_OPEN_CODE_BASE_URL: 'http://127.0.0.1:5096/',
    }, '/app')
    expect(cloneConfig.opencode.baseUrl).toBe('http://127.0.0.1:5096')
    expect(cloneConfig.opencode.password).toBeUndefined()

    expect(() => loadConfig({
      ...clone,
      OPEN_CODE_BASE_URL: 'http://127.0.0.1:4096',
      TEST_OPEN_CODE_BASE_URL: 'http://127.0.0.1:4096/',
    }, '/app')).toThrow('OpenCode')

    expect(() => loadConfig({
      ...production,
      OPEN_CODE_BASE_URL: 'not-a-url',
    }, '/app')).toThrow('OPEN_CODE_BASE_URL')

    expect(() => loadConfig({
      ...production,
      OPENCODE_TIMEOUT_MS: '0',
    }, '/app')).toThrow('OPENCODE_TIMEOUT_MS')

    expect(loadConfig({ ...production, MAX_CONTEXT_TOKENS: '0' }, '/app').opencode.maxContextTokens).toBe(0)
    expect(loadConfig({ ...production, MAX_CONTEXT_TOKENS: '120000' }, '/app').opencode.maxContextTokens).toBe(120_000)
    expect(() => loadConfig({ ...production, MAX_CONTEXT_TOKENS: '-1' }, '/app')).toThrow('MAX_CONTEXT_TOKENS')
    expect(() => loadConfig({ ...production, MAX_CONTEXT_TOKENS: 'abc' }, '/app')).toThrow('MAX_CONTEXT_TOKENS')
  })

  test('resolves opencode configPath and enforces clone config path separation', () => {
    const prodConfig = loadConfig({ ...production, OPENCODE_CONFIG_PATH: './opencode.json' }, '/app')
    expect(prodConfig.opencode.configPath).toBe('/app/opencode.json')

    const cloneConfig = loadConfig({
      ...clone,
      OPENCODE_CONFIG_PATH: './opencode.json',
      TEST_OPENCODE_CONFIG_PATH: './opencode-test.json',
    }, '/app')
    expect(cloneConfig.opencode.configPath).toBe('/app/opencode-test.json')

    expect(() => loadConfig({
      ...clone,
      OPENCODE_CONFIG_PATH: './opencode.json',
      TEST_OPENCODE_CONFIG_PATH: './opencode.json',
    }, '/app')).toThrow('Clone OpenCode config path')
  })

  test('loads voice/STT config with defaults, validation, and OpenRouter key fallback', () => {
    const defaults = loadConfig(production, '/app')
    expect(defaults.voice).toEqual({
      mode: 'transcribe',
      sttBaseUrl: 'https://openrouter.ai/api/v1',
      sttModel: 'qwen/qwen3-asr-flash-2026-02-10',
      sttProtocol: 'auto',
    })

    const withOpenRouterKey = loadConfig({
      ...production,
      OPENROUTER_API_KEY: 'or-fallback-key',
      VOICE_MODE: 'transcribe',
      STT_PROTOCOL: 'openrouter-chat',
      STT_LANGUAGE: 'ru',
    }, '/app')
    expect(withOpenRouterKey.voice.sttApiKey).toBe('or-fallback-key')
    expect(withOpenRouterKey.voice.mode).toBe('transcribe')
    expect(withOpenRouterKey.voice.sttProtocol).toBe('openrouter-chat')
    expect(withOpenRouterKey.voice.sttLanguage).toBe('ru')

    expect(() => loadConfig({ ...production, VOICE_MODE: 'weird' }, '/app')).toThrow('VOICE_MODE')
    expect(() => loadConfig({ ...production, STT_PROTOCOL: 'grpc' }, '/app')).toThrow('STT_PROTOCOL')
  })
})
