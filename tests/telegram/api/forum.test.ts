import { expect, test } from 'bun:test'
import { createTelegramApi } from '@/telegram/api'

test('createForumTopic posts the chat ID and topic name', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const topic = { message_thread_id: 22, name: 'Ops', icon_color: 7322096 }
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async (url, init) => {
      calls.push({ url, init })
      return Response.json({ ok: true, result: topic })
    },
  })

  const params = { chat_id: -4503599627370495, name: 'Ops' }
  expect(await api.createForumTopic(params)).toEqual(topic)
  expect(calls).toEqual([{
    url: 'https://api.telegram.org/bot123:TEST_TOKEN/createForumTopic',
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
  }])
})

test('editForumTopic posts the topic ID and returns true', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async (url, init) => {
      calls.push({ url, init })
      return Response.json({ ok: true, result: true })
    },
  })
  const params = { chat_id: -4503599627370495, message_thread_id: 22, name: 'New' }

  expect(await api.editForumTopic(params)).toBe(true)
  expect(calls).toEqual([{
    url: 'https://api.telegram.org/bot123:TEST_TOKEN/editForumTopic',
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
  }])
})
