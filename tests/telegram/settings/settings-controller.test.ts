import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'
import type { IOpenCodeModelRef } from '@/opencode/client'
import {
  FavoriteModelsStore,
  type ICredentialSummary,
  type ICustomModelInput,
  type ICustomProviderInput,
  type IIntegrationSummary,
  type IModelFilter,
  type IModelSummary,
  type IOpenCodeProviderService,
  type IProviderSummary,
} from '@/opencode/providers'
import type { ITelegramInlineKeyboardMarkup, ITelegramMessage } from '@/telegram/api/types'
import { SettingsController, type TSettingsApi } from '@/telegram/settings'
import type { IThread } from '@/threads/thread-types'

interface ISentRecord {
  method: 'sendRichMessage' | 'sendMessage' | 'editMessageText'
  text: string
  messageId?: number
  markup?: ITelegramInlineKeyboardMarkup
}

function makeThread(threadId: number | null = 101): IThread {
  return {
    id: 1,
    botId: 55,
    chatId: 77,
    messageThreadId: threadId,
    kind: threadId === null ? 'general' : 'dynamic',
    title: threadId === null ? 'General' : 'Physics',
    profile: threadId === null ? 'general' : 'dynamic',
    workspacePath: '/w',
    opencodeSessionId: 'sess-1',
    shouldRename: false,
  }
}

function createHarness(options: { canEditCustomConfig?: boolean; wizardTtlMs?: number; favorites?: FavoriteModelsStore; defaultSttModel?: string } = {}) {
  const sent: ISentRecord[] = []
  const alerts: Array<{ text?: string; showAlert?: boolean }> = []
  const deletedMessageIds: number[] = []
  const connectedKeys: Array<{ integrationId: string; apiKey: string }> = []
  const customModels: ICustomModelInput[] = []
  const customProviders: ICustomProviderInput[] = []
  const topicSwitches: IOpenCodeModelRef[] = []
  const defaultSwitches: IOpenCodeModelRef[] = []
  let nowMs = 1_000
  let nextMessageId = 10

  const integrations: IIntegrationSummary[] = [
    { id: 'openrouter', name: 'OpenRouter', connectedCount: 1, hasKeyMethod: true, oauthMethods: [] },
    { id: 'anthropic', name: 'Anthropic', connectedCount: 0, hasKeyMethod: true, oauthMethods: [{ id: 'oauth', label: 'Claude Pro' }] },
  ]
  const providers: IProviderSummary[] = [
    { id: 'openrouter', name: 'OpenRouter', activation: 'enabled', integrationId: 'openrouter' },
    { id: 'anthropic', name: 'Anthropic', activation: 'auto', integrationId: 'anthropic' },
  ]
  const models: IModelSummary[] = [
    { id: 'openrouter/deepseek/deepseek-chat', modelId: 'deepseek/deepseek-chat', providerId: 'openrouter', name: 'DeepSeek Chat', enabled: true },
    { id: 'openrouter/anthropic/claude-sonnet-4', modelId: 'anthropic/claude-sonnet-4', providerId: 'openrouter', name: 'Claude Sonnet 4', enabled: true },
  ]
  const creds: ICredentialSummary[] = [{ id: 'c1', integrationId: 'openrouter', label: 'Main', active: true, type: 'key' }]

  const api: TSettingsApi = {
    sendRichMessage: async (params) => {
      const id = ++nextMessageId
      sent.push({ method: 'sendRichMessage', text: params.rich_message.markdown ?? '', messageId: id, markup: params.reply_markup })
      return { message_id: id, date: 0, chat: { id: 77, type: 'private' as const } } as ITelegramMessage
    },
    sendMessage: async (params) => {
      const id = ++nextMessageId
      sent.push({ method: 'sendMessage', text: params.text, messageId: id, markup: params.reply_markup })
      return { message_id: id, date: 0, chat: { id: 77, type: 'private' as const } } as ITelegramMessage
    },
    editMessageText: async (params) => {
      sent.push({
        method: 'editMessageText',
        text: params.rich_message?.markdown ?? params.text ?? '',
        messageId: params.message_id,
        markup: params.reply_markup,
      })
      return true
    },
    answerCallbackQuery: async (params) => {
      alerts.push({ text: params.text, showAlert: params.show_alert })
      return true
    },
    deleteMessage: async (params) => {
      deletedMessageIds.push(params.message_id)
      return true
    },
  }

  const service: IOpenCodeProviderService = {
    canEditCustomConfig: () => options.canEditCustomConfig ?? true,
    missingConfigHint: () => 'Не задан TEST_OPENCODE_CONFIG_PATH',
    listIntegrations: async () => integrations,
    listProviders: async () => providers,
    listModels: async (filter?: IModelFilter) => models.filter((item) => {
      if (filter?.providerId && item.providerId !== filter.providerId) return false
      if (filter?.query && !item.name.toLowerCase().includes(filter.query.toLowerCase())) return false
      return true
    }),
    getDefaultModel: async () => models[0] ?? null,
    connectApiKey: async (integrationId, apiKey) => { connectedKeys.push({ integrationId, apiKey }) },
    listCredentials: async () => creds,
    activateCredential: async () => {},
    removeCredential: async () => {},
    startOAuth: async () => ({ attemptId: 'att-1', url: 'https://oauth.test', instructions: 'Login', mode: 'auto', paste: false }),
    pollOAuthStatus: async () => ({ status: 'complete' }),
    completeOAuth: async () => {},
    cancelOAuth: async () => {},
    addCustomProvider: async (input) => {
      customProviders.push(input)
      providers.push({ id: input.id, name: input.id, activation: 'enabled' })
    },
    addCustomModel: async (input) => {
      customModels.push(input)
      models.push({ id: `${input.providerId}/${input.modelId}`, modelId: input.modelId, providerId: input.providerId, name: input.name || input.modelId, enabled: true })
    },
    removeCustomModel: async () => true,
    selectModelForThread: async (_thread, model) => { topicSwitches.push(model); return 'sess-1' },
    setDefaultModel: async (model) => { defaultSwitches.push(model) },
    getThreadInputCapabilities: async () => ({ supportsImage: true, supportsPdf: true, supportsAudio: false, isKnown: true }),
  }

  const controller = new SettingsController({
    api,
    chatId: 77,
    service,
    ...(options.favorites ? { favorites: options.favorites } : {}),
    ...(options.defaultSttModel ? { defaultSttModel: options.defaultSttModel } : {}),
    resolveThread: async (threadId) => makeThread(threadId),
    wizardTtlMs: options.wizardTtlMs,
    now: () => nowMs,
  })

  return {
    controller,
    sent,
    alerts,
    deletedMessageIds,
    connectedKeys,
    customModels,
    customProviders,
    topicSwitches,
    defaultSwitches,
    advanceTime: (ms: number) => { nowMs += ms },
  }
}

function findButton(panel: ISentRecord | undefined, labelIncludes: string): string {
  for (const row of panel?.markup?.inline_keyboard ?? []) {
    for (const button of row) {
      if (button.text.includes(labelIncludes) && button.callback_data) return button.callback_data
    }
  }
  throw new Error(`Button "${labelIncludes}" not found in panel`)
}

describe('SettingsController', () => {
  test('renders /models, searches by query, and switches topic and default models with short callback_data', async () => {
    const h = createHarness()
    const thread = makeThread(101)
    expect(await h.controller.handleMessage(thread, { message_id: 1, chat: { id: 77, type: 'private' }, text: '/models' })).toBe(true)

    const home = h.sent.at(-1)
    const providerCb = findButton(home, 'OpenRouter')
    expect(Buffer.byteLength(providerCb, 'utf8')).toBeLessThanOrEqual(64)

    await h.controller.handleCallback({ id: 'cb-1', from: { id: 77, is_bot: false }, message: { message_id: home!.messageId!, message_thread_id: 101, chat: { id: 77, type: 'private' } }, data: providerCb })
    const modelCb = findButton(h.sent.at(-1), 'Claude Sonnet 4')
    await h.controller.handleCallback({ id: 'cb-2', from: { id: 77, is_bot: false }, message: { message_id: home!.messageId!, message_thread_id: 101, chat: { id: 77, type: 'private' } }, data: modelCb })

    const detail = h.sent.at(-1)
    await h.controller.handleCallback({ id: 'cb-3', from: { id: 77, is_bot: false }, message: { message_id: detail!.messageId!, message_thread_id: 101, chat: { id: 77, type: 'private' } }, data: findButton(detail, 'Для этого топика') })
    await h.controller.handleCallback({ id: 'cb-4', from: { id: 77, is_bot: false }, message: { message_id: detail!.messageId!, message_thread_id: 101, chat: { id: 77, type: 'private' } }, data: findButton(detail, 'По умолчанию') })

    expect(h.topicSwitches).toEqual([{ providerID: 'openrouter', id: 'anthropic/claude-sonnet-4' }])
    expect(h.defaultSwitches).toEqual([{ providerID: 'openrouter', id: 'anthropic/claude-sonnet-4' }])

    await h.controller.handleMessage(thread, { message_id: 2, chat: { id: 77, type: 'private' }, text: '/models deepseek' })
    expect(h.sent.at(-1)?.text).toContain('Поиск: deepseek')
  })

  test('connects API key via /providers, deletes user secret message, and never echoes secret', async () => {
    const h = createHarness()
    const thread = makeThread(101)
    await h.controller.handleMessage(thread, { message_id: 1, chat: { id: 77, type: 'private' }, text: '/providers' })
    const home = h.sent.at(-1)!
    await h.controller.handleCallback({ id: 'cb-1', from: { id: 77, is_bot: false }, message: { message_id: home.messageId!, message_thread_id: 101, chat: { id: 77, type: 'private' } }, data: findButton(home, 'OpenRouter') })
    const detail = h.sent.at(-1)!
    await h.controller.handleCallback({ id: 'cb-2', from: { id: 77, is_bot: false }, message: { message_id: detail.messageId!, message_thread_id: 101, chat: { id: 77, type: 'private' } }, data: findButton(detail, 'API-ключ') })

    const secret = 'sk-or-v1-super-secret-value'
    expect(await h.controller.handleMessage(thread, { message_id: 55, chat: { id: 77, type: 'private' }, text: secret })).toBe(true)
    expect(h.deletedMessageIds).toEqual([55])
    expect(h.connectedKeys).toEqual([{ integrationId: 'openrouter', apiKey: secret }])
    expect(h.sent.map((entry) => entry.text).join('\n')).not.toContain(secret)
  })

  test('adds custom OpenRouter model slug and custom OpenAI-compatible provider via wizard', async () => {
    const h = createHarness()
    const thread = makeThread(202)
    await h.controller.handleMessage(thread, { message_id: 1, chat: { id: 77, type: 'private' }, text: '/providers' })
    const home = h.sent.at(-1)!

    await h.controller.handleCallback({ id: 'cb-1', from: { id: 77, is_bot: false }, message: { message_id: home.messageId!, message_thread_id: 202, chat: { id: 77, type: 'private' } }, data: findButton(home, 'OpenRouter') })
    const detail = h.sent.at(-1)!
    await h.controller.handleCallback({ id: 'cb-2', from: { id: 77, is_bot: false }, message: { message_id: detail.messageId!, message_thread_id: 202, chat: { id: 77, type: 'private' } }, data: findButton(detail, 'Добавить модель') })

    await h.controller.handleMessage(thread, { message_id: 2, chat: { id: 77, type: 'private' }, text: 'my-org/very-long-custom-openrouter-slug-name-v2:free' })
    await h.controller.handleMessage(thread, { message_id: 3, chat: { id: 77, type: 'private' }, text: 'Custom OR Slug' })
    expect(h.customModels).toEqual([{ providerId: 'openrouter', modelId: 'my-org/very-long-custom-openrouter-slug-name-v2:free', name: 'Custom OR Slug' }])

    const added = h.sent.at(-1)!
    const switchBtn = findButton(added, 'Включить для этого топика')
    expect(Buffer.byteLength(switchBtn, 'utf8')).toBeLessThanOrEqual(64)
    await h.controller.handleCallback({ id: 'cb-3', from: { id: 77, is_bot: false }, message: { message_id: added.messageId!, message_thread_id: 202, chat: { id: 77, type: 'private' } }, data: switchBtn })
    expect(h.topicSwitches.at(-1)).toEqual({ providerID: 'openrouter', id: 'my-org/very-long-custom-openrouter-slug-name-v2:free' })

    await h.controller.handleMessage(thread, { message_id: 4, chat: { id: 77, type: 'private' }, text: '/providers' })
    const pHome = h.sent.at(-1)!
    await h.controller.handleCallback({ id: 'cb-4', from: { id: 77, is_bot: false }, message: { message_id: pHome.messageId!, message_thread_id: 202, chat: { id: 77, type: 'private' } }, data: findButton(pHome, 'Кастомный провайдер') })
    await h.controller.handleMessage(thread, { message_id: 5, chat: { id: 77, type: 'private' }, text: 'local-vllm' })
    await h.controller.handleMessage(thread, { message_id: 6, chat: { id: 77, type: 'private' }, text: 'https://vllm.example.com/v1' })
    await h.controller.handleMessage(thread, { message_id: 7, chat: { id: 77, type: 'private' }, text: 'vllm-secret' })
    await h.controller.handleMessage(thread, { message_id: 8, chat: { id: 77, type: 'private' }, text: 'qwen/qwen3-32b' })

    expect(h.deletedMessageIds).toContain(7)
    expect(h.customProviders).toEqual([{ id: 'local-vllm', baseUrl: 'https://vllm.example.com/v1', apiKey: 'vllm-secret' }])
    expect(h.customModels.at(-1)).toEqual({ providerId: 'local-vllm', modelId: 'qwen/qwen3-32b' })
  })

  test('expires wizards after TTL, supports /cancel, and alerts on unknown callback tokens', async () => {
    const h = createHarness({ wizardTtlMs: 5_000 })
    const thread = makeThread(101)
    await h.controller.handleMessage(thread, { message_id: 1, chat: { id: 77, type: 'private' }, text: '/providers' })
    const home = h.sent.at(-1)!
    await h.controller.handleCallback({ id: 'cb-1', from: { id: 77, is_bot: false }, message: { message_id: home.messageId!, message_thread_id: 101, chat: { id: 77, type: 'private' } }, data: findButton(home, 'OpenRouter') })
    const detail = h.sent.at(-1)!
    await h.controller.handleCallback({ id: 'cb-2', from: { id: 77, is_bot: false }, message: { message_id: detail.messageId!, message_thread_id: 101, chat: { id: 77, type: 'private' } }, data: findButton(detail, 'API-ключ') })

    h.advanceTime(6_000)
    expect(await h.controller.handleMessage(thread, { message_id: 2, chat: { id: 77, type: 'private' }, text: 'normal message after expiry' })).toBe(false)

    await h.controller.handleCallback({ id: 'cb-3', from: { id: 77, is_bot: false }, message: { message_id: detail.messageId!, message_thread_id: 101, chat: { id: 77, type: 'private' } }, data: findButton(detail, 'API-ключ') })
    expect(await h.controller.handleMessage(thread, { message_id: 3, chat: { id: 77, type: 'private' }, text: '/cancel' })).toBe(true)
    expect(await h.controller.handleMessage(thread, { message_id: 4, chat: { id: 77, type: 'private' }, text: 'after cancel' })).toBe(false)

    expect(await h.controller.handleCallback({ id: 'cb-stale', from: { id: 77, is_bot: false }, message: { message_id: 1, message_thread_id: 101, chat: { id: 77, type: 'private' } }, data: 'cfg:99999' })).toBe(true)
    expect(h.alerts.at(-1)?.showAlert).toBe(true)
  })

  test('supports /model favorites quick-switcher, persistence, /model_settings, and add-to-list button', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jarvis-fav-'))
    try {
      const storePath = join(dir, 'favorite-models.json')
      const h = createHarness({ favorites: new FavoriteModelsStore(storePath), defaultSttModel: 'qwen/env-asr' })
      const thread = makeThread(303)

      expect(await h.controller.handleMessage(thread, { message_id: 1, chat: { id: 77, type: 'private' }, text: '/model' })).toBe(true)
      expect(h.sent.at(-1)?.text).toContain('Список избранных пока пуст')
      expect(h.sent.at(-1)?.text).toContain('qwen/env-asr (из .env)')

      expect(await h.controller.handleMessage(thread, { message_id: 2, chat: { id: 77, type: 'private' }, text: '/model_settings' })).toBe(true)
      const settingsHome = h.sent.at(-1)!
      await h.controller.handleCallback({ id: 'cb-p', from: { id: 77, is_bot: false }, message: { message_id: settingsHome.messageId!, message_thread_id: 303, chat: { id: 77, type: 'private' } }, data: findButton(settingsHome, 'OpenRouter') })
      await h.controller.handleCallback({ id: 'cb-m', from: { id: 77, is_bot: false }, message: { message_id: settingsHome.messageId!, message_thread_id: 303, chat: { id: 77, type: 'private' } }, data: findButton(h.sent.at(-1), 'Claude Sonnet 4') })
      await h.controller.handleCallback({ id: 'cb-fav', from: { id: 77, is_bot: false }, message: { message_id: settingsHome.messageId!, message_thread_id: 303, chat: { id: 77, type: 'private' } }, data: findButton(h.sent.at(-1), 'Добавить в список') })
      expect(h.alerts.at(-1)?.text).toContain('Добавлено')

      await h.controller.handleCallback({ id: 'cb-stt', from: { id: 77, is_bot: false }, message: { message_id: settingsHome.messageId!, message_thread_id: 303, chat: { id: 77, type: 'private' } }, data: findButton(h.sent.at(-1), 'Для голосовых') })
      expect(h.alerts.at(-1)?.text).toContain('Модель для голосовых')

      const persisted = new FavoriteModelsStore(storePath)
      expect((await persisted.getSttModel())?.modelId).toBe('anthropic/claude-sonnet-4')

      await h.controller.handleCallback({ id: 'cb-stt-reset', from: { id: 77, is_bot: false }, message: { message_id: settingsHome.messageId!, message_thread_id: 303, chat: { id: 77, type: 'private' } }, data: findButton(h.sent.at(-1), 'Сбросить на .env') })
      expect(h.alerts.at(-1)?.text).toContain('сброшены на .env')
      expect(await new FavoriteModelsStore(storePath).getSttModel()).toBeNull()

      await h.controller.handleCallback({ id: 'cb-stt-2', from: { id: 77, is_bot: false }, message: { message_id: settingsHome.messageId!, message_thread_id: 303, chat: { id: 77, type: 'private' } }, data: findButton(h.sent.at(-1), 'Для голосовых') })
      const h2 = createHarness({ favorites: new FavoriteModelsStore(storePath), defaultSttModel: 'qwen/env-asr' })
      await h2.controller.handleMessage(thread, { message_id: 3, chat: { id: 77, type: 'private' }, text: '/model' })
      const favPanel = h2.sent.at(-1)!
      expect(favPanel.text).toContain('anthropic/claude-sonnet-4 (Telegram)')
      await h2.controller.handleCallback({ id: 'cb-use', from: { id: 77, is_bot: false }, message: { message_id: favPanel.messageId!, message_thread_id: 303, chat: { id: 77, type: 'private' } }, data: findButton(favPanel, 'Claude Sonnet 4') })
      expect(h2.topicSwitches).toEqual([{ providerID: 'openrouter', id: 'anthropic/claude-sonnet-4' }])

      await h2.controller.handleCallback({ id: 'cb-mng', from: { id: 77, is_bot: false }, message: { message_id: favPanel.messageId!, message_thread_id: 303, chat: { id: 77, type: 'private' } }, data: findButton(h2.sent.at(-1), 'Убрать из списка') })
      await h2.controller.handleCallback({ id: 'cb-rm', from: { id: 77, is_bot: false }, message: { message_id: favPanel.messageId!, message_thread_id: 303, chat: { id: 77, type: 'private' } }, data: findButton(h2.sent.at(-1), 'Claude Sonnet 4') })
      expect(h2.sent.at(-1)?.text).toContain('Список избранных пока пуст')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
