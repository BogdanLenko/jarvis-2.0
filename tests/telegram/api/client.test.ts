import { expect, test } from 'bun:test'
import { createTelegramApi } from '@/telegram/api'

test('getMe posts JSON to the bot endpoint and preserves a 52-bit user ID', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const user = { id: 4503599627370495, is_bot: true, first_name: 'Jarvis' }
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async (url, init) => {
      calls.push({ url, init })
      return Response.json({ ok: true, result: user })
    },
  })

  expect(await api.getMe()).toEqual(user)
  expect(calls).toEqual([{
    url: 'https://api.telegram.org/bot123:TEST_TOKEN/getMe',
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    },
  }])
})

test('getUpdates posts long-poll arguments and forwards the abort signal', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const updates = [{ update_id: 42, message: { message_id: 1, date: 0, chat: { id: -4503599627370495, type: 'supergroup' as const }, text: 'hi' } }]
  const controller = new AbortController()
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async (url, init) => {
      calls.push({ url, init })
      return Response.json({ ok: true, result: updates })
    },
  })

  expect(await api.getUpdates({ offset: 41, timeout: 30, allowed_updates: ['message', 'callback_query'] }, controller.signal)).toEqual(updates)
  expect(calls).toEqual([{
    url: 'https://api.telegram.org/bot123:TEST_TOKEN/getUpdates',
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ offset: 41, timeout: 30, allowed_updates: ['message', 'callback_query'] }),
      signal: controller.signal,
    },
  }])
})

test('custom baseUrl is normalized before constructing the bot URL', async () => {
  const urls: string[] = []
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    baseUrl: 'https://proxy.example.test/custom///',
    fetch: async (url) => {
      urls.push(url)
      return Response.json({ ok: true, result: { id: 1, is_bot: true, first_name: 'Bot' } })
    },
  })

  await api.getMe()
  expect(urls).toEqual(['https://proxy.example.test/custom/bot123:TEST_TOKEN/getMe'])
})

test('setMyCommands posts the command list to Telegram API', async () => {
  const calls: { url: string; body: string }[] = []
  const commands = [
    { command: 'start', description: 'Создать системные темы Inbox и Daemon' },
    { command: 'models', description: 'Выбор и поиск моделей OpenCode' },
    { command: 'providers', description: 'Провайдеры, API-ключи и кастомные модели' },
    { command: 'tasks', description: 'Активные напоминания и крон-задачи' },
    { command: 'cancel', description: 'Отменить текущую настройку' },
  ]
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async (url, init) => {
      calls.push({ url, body: String(init.body) })
      return Response.json({ ok: true, result: true })
    },
  })

  expect(await api.setMyCommands?.({ commands })).toBe(true)
  expect(calls).toEqual([{
    url: 'https://api.telegram.org/bot123:TEST_TOKEN/setMyCommands',
    body: JSON.stringify({ commands }),
  }])
})
