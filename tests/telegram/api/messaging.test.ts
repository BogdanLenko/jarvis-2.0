import { expect, test } from 'bun:test'
import { createTelegramApi } from '@/telegram/api'

test('sendRichMessage sends markdown, thread, and inline buttons', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const message = { message_id: 5, date: 0, chat: { id: -4503599627370495, type: 'supergroup' as const } }
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async (url, init) => {
      calls.push({ url, init })
      return Response.json({ ok: true, result: message })
    },
  })
  const params = {
    chat_id: -4503599627370495,
    message_thread_id: 22,
    rich_message: { markdown: '**hello**' },
    reply_markup: { inline_keyboard: [[{ text: 'OK', callback_data: 'accept' }]] },
  }

  expect(await api.sendRichMessage(params)).toEqual(message)
  expect(calls).toEqual([{
    url: 'https://api.telegram.org/bot123:TEST_TOKEN/sendRichMessage',
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
  }])
})

test('sendMessage sends plain text without a topic when omitted', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const message = { message_id: 5, date: 0, chat: { id: 4503599627370495, type: 'private' as const }, text: 'hello' }
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async (url, init) => {
      calls.push({ url, init })
      return Response.json({ ok: true, result: message })
    },
  })
  const params = { chat_id: 4503599627370495, text: 'hello' }

  expect(await api.sendMessage(params)).toEqual(message)
  expect(calls).toEqual([{
    url: 'https://api.telegram.org/bot123:TEST_TOKEN/sendMessage',
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
  }])
})

test('answerCallbackQuery posts the query ID and optional text', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async (url, init) => {
      calls.push({ url, init })
      return Response.json({ ok: true, result: true })
    },
  })
  const params = { callback_query_id: 'callback-1', text: 'Done' }

  expect(await api.answerCallbackQuery(params)).toBe(true)
  expect(calls).toEqual([{
    url: 'https://api.telegram.org/bot123:TEST_TOKEN/answerCallbackQuery',
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
  }])
})

test('sendRichMessage accepts HTML without a thread', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const message = { message_id: 9, date: 0, chat: { id: 41, type: 'private' as const } }
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async (url, init) => {
      calls.push({ url, init })
      return Response.json({ ok: true, result: message })
    },
  })
  const params = { chat_id: 41, rich_message: { html: '<b>hello</b>' } }

  expect(await api.sendRichMessage(params)).toEqual(message)
  expect(calls[0]?.url).toBe('https://api.telegram.org/bot123:TEST_TOKEN/sendRichMessage')
  expect(calls[0]?.init.body).toBe(JSON.stringify(params))
})

test('sendMessage includes an inline keyboard in a topic', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const message = { message_id: 10, date: 0, chat: { id: 41, type: 'supergroup' as const } }
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async (url, init) => {
      calls.push({ url, init })
      return Response.json({ ok: true, result: message })
    },
  })
  const params = {
    chat_id: 41,
    message_thread_id: 8,
    text: 'Choose',
    reply_markup: { inline_keyboard: [[{ text: 'Go', callback_data: 'go' }]] },
  }

  expect(await api.sendMessage(params)).toEqual(message)
  expect(calls[0]?.url).toBe('https://api.telegram.org/bot123:TEST_TOKEN/sendMessage')
  expect(calls[0]?.init.body).toBe(JSON.stringify(params))
})

test('sendRichMessageDraft posts draft_id, rich_message, and can_stop', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async (url, init) => {
      calls.push({ url, init })
      return Response.json({ ok: true, result: true })
    },
  })
  const params = {
    chat_id: 41,
    message_thread_id: 8,
    draft_id: 101,
    rich_message: { markdown: '<tg-thinking>Думаю...</tg-thinking>' },
    can_stop: true,
  }

  expect(await api.sendRichMessageDraft(params)).toBe(true)
  expect(calls[0]?.url).toBe('https://api.telegram.org/bot123:TEST_TOKEN/sendRichMessageDraft')
  expect(calls[0]?.init.body).toBe(JSON.stringify(params))
})

test('editMessageText supports rich_message updates', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const message = { message_id: 15, date: 0, chat: { id: 41, type: 'private' as const } }
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async (url, init) => {
      calls.push({ url, init })
      return Response.json({ ok: true, result: message })
    },
  })
  const params = {
    chat_id: 41,
    message_id: 15,
    rich_message: { markdown: '**Готово**' },
  }

  expect(await api.editMessageText(params)).toEqual(message)
  expect(calls[0]?.url).toBe('https://api.telegram.org/bot123:TEST_TOKEN/editMessageText')
  expect(calls[0]?.init.body).toBe(JSON.stringify(params))
})

test('deleteMessage posts chat_id and message_id and answerCallbackQuery supports show_alert', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async (url, init) => {
      calls.push({ url, init })
      return Response.json({ ok: true, result: true })
    },
  })

  expect(await api.deleteMessage({ chat_id: 41, message_id: 99 })).toBe(true)
  expect(await api.answerCallbackQuery({ callback_query_id: 'cb-2', text: 'Alert', show_alert: true })).toBe(true)
  expect(calls).toHaveLength(2)
  expect(calls[0]?.url).toBe('https://api.telegram.org/bot123:TEST_TOKEN/deleteMessage')
  expect(calls[0]?.init.body).toBe(JSON.stringify({ chat_id: 41, message_id: 99 }))
  expect(calls[1]?.init.body).toBe(JSON.stringify({ callback_query_id: 'cb-2', text: 'Alert', show_alert: true }))
})

test('sendRichMessage with attachments uses multipart FormData without JSON content-type', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const message = { message_id: 21, date: 0, chat: { id: 41, type: 'private' as const } }
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async (url, init) => {
      calls.push({ url, init })
      return Response.json({ ok: true, result: message })
    },
  })
  const bytes = new Uint8Array([137, 80, 78, 71])
  await api.sendRichMessage({
    chat_id: 41,
    message_thread_id: 5,
    rich_message: {
      markdown: '![](tg://photo?id=media_1 "Chart")',
      media: [{ id: 'media_1', media: { type: 'photo', media: 'attach://media_1' } }],
    },
    attachments: [{ fieldName: 'media_1', fileName: 'chart.png', data: bytes, mimeType: 'image/png' }],
  })

  expect(calls[0]?.url).toBe('https://api.telegram.org/bot123:TEST_TOKEN/sendRichMessage')
  expect(calls[0]?.init.headers).toBeUndefined()
  const form = calls[0]?.init.body
  expect(form).toBeInstanceOf(FormData)
  expect((form as FormData).get('chat_id')).toBe('41')
  expect((form as FormData).get('message_thread_id')).toBe('5')
  expect((form as FormData).get('media_1')).toBeInstanceOf(File)
})

test('sendPhoto, sendDocument, getFile, and downloadFile handle files safely without leaking tokens', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const api = createTelegramApi({
    token: '123:SECRET_TOKEN',
    fetch: async (url, init) => {
      calls.push({ url, init })
      if (url.endsWith('/getFile')) {
        return Response.json({ ok: true, result: { file_id: 'f1', file_unique_id: 'u1', file_path: 'documents/test.pdf' } })
      }
      if (url.includes('/file/bot123:SECRET_TOKEN/')) {
        return new Response(new Uint8Array([1, 2, 3]), { status: 200 })
      }
      return Response.json({ ok: true, result: { message_id: 1, date: 0, chat: { id: 41, type: 'private' } } })
    },
  })
  const file = { fileName: 'report.pdf', data: new Uint8Array([37, 80, 68, 70]), mimeType: 'application/pdf' }
  await api.sendPhoto({ chat_id: 41, message_thread_id: 9, photo: { ...file, fileName: 'a.png', mimeType: 'image/png' }, caption: 'Preview' })
  await api.sendDocument({ chat_id: 41, message_thread_id: 9, document: file, caption: 'Original' })
  const info = await api.getFile({ file_id: 'f1' })
  expect(info.file_path).toBe('documents/test.pdf')
  const bytes = await api.downloadFile('documents/test.pdf')
  expect([...bytes]).toEqual([1, 2, 3])
  expect(calls[0]?.init.body).toBeInstanceOf(FormData)
  expect(calls[1]?.init.body).toBeInstanceOf(FormData)

  const failingApi = createTelegramApi({
    token: '123:SECRET_TOKEN',
    fetch: async () => new Response('boom 123:SECRET_TOKEN', { status: 500 }),
  })
  try {
    await failingApi.downloadFile('documents/test.pdf')
    throw new Error('Expected failure')
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : ''
    expect(message).toContain('HTTP 500')
    expect(message).not.toContain('SECRET_TOKEN')
  }
})

test('sendWidget, answerWidgetQuery, and editMessageWidgetData post JSON payloads', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const widgetMsg = { message_id: 77, date: 0, chat: { id: 41, type: 'private' as const } }
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async (url, init) => {
      calls.push({ url, init })
      return Response.json({ ok: true, result: url.endsWith('/sendWidget') ? widgetMsg : true })
    },
  })
  const sendParams = { chat_id: 41, message_thread_id: 9, html: '<div>ok</div>', height: 320, chat_data: '1,2', allow_queries: true }
  const answerParams = { widget_query_id: 'wq-1', data: 'ok' }
  const editParams = { chat_id: 41, message_id: 77, chat_data: '3,4' }

  expect(await api.sendWidget(sendParams)).toEqual(widgetMsg)
  expect(await api.answerWidgetQuery(answerParams)).toBe(true)
  expect(await api.editMessageWidgetData(editParams)).toBe(true)
  expect(calls.map((entry) => entry.url)).toEqual([
    'https://api.telegram.org/bot123:TEST_TOKEN/sendWidget',
    'https://api.telegram.org/bot123:TEST_TOKEN/answerWidgetQuery',
    'https://api.telegram.org/bot123:TEST_TOKEN/editMessageWidgetData',
  ])
  expect(calls[0]?.init.body).toBe(JSON.stringify(sendParams))
  expect(calls[1]?.init.body).toBe(JSON.stringify(answerParams))
  expect(calls[2]?.init.body).toBe(JSON.stringify(editParams))
})
