import { expect, test } from 'bun:test'
import { createTelegramApi } from '@/telegram/api'

test('HTTP failure is rejected even if its JSON claims success', async () => {
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async () => Response.json({ ok: true, result: true }, { status: 503 }),
  })

  try {
    await api.getMe()
    throw new Error('Expected HTTP error')
  } catch (error: unknown) {
    expect(error).toMatchObject({ name: 'TelegramApiError', kind: 'http', status: 503, method: 'getMe' })
    expect((error as Error).message).toContain('503')
    expect((error as Error).message).not.toContain('123:TEST_TOKEN')
  }
})

test('a broken HTTP response keeps its HTTP status without leaking its body', async () => {
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async () => new Response('upstream failed: 123:TEST_TOKEN', { status: 502 }),
  })

  try {
    await api.getMe()
    throw new Error('Expected HTTP error')
  } catch (error: unknown) {
    expect(error).toMatchObject({ name: 'TelegramApiError', kind: 'http', status: 502, method: 'getMe' })
    expect((error as Error).message).toContain('502')
    expect((error as Error).message).not.toContain('123:TEST_TOKEN')
  }
})

test('network failures are classified without leaking the request URL', async () => {
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async (url) => { throw new TypeError(`connect failed for ${url}`) },
  })

  try {
    await api.getMe()
    throw new Error('Expected network error')
  } catch (error: unknown) {
    expect(error).toMatchObject({ name: 'TelegramApiError', kind: 'network', method: 'getMe' })
    expect((error as Error).message).toContain('network')
    expect((error as Error).message).not.toContain('123:TEST_TOKEN')
    expect((error as Error).stack).not.toContain('123:TEST_TOKEN')
    expect(JSON.stringify(error)).not.toContain('123:TEST_TOKEN')
  }
})

test('malformed JSON response is a token-safe parse error', async () => {
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async () => new Response('123:TEST_TOKEN is not json'),
  })

  try {
    await api.getMe()
    throw new Error('Expected parse error')
  } catch (error: unknown) {
    expect(error).toMatchObject({ name: 'TelegramApiError', kind: 'parse', method: 'getMe', status: 200 })
    expect((error as Error).message).toContain('JSON')
    expect((error as Error).message).not.toContain('123:TEST_TOKEN')
    expect((error as Error).stack).not.toContain('123:TEST_TOKEN')
  }
})

test('an aborted long poll is distinguishable from a network failure', async () => {
  const controller = new AbortController()
  controller.abort()
  const api = createTelegramApi({
    token: '123:TEST_TOKEN',
    fetch: async () => { throw new DOMException('aborted 123:TEST_TOKEN', 'AbortError') },
  })

  try {
    await api.getUpdates({}, controller.signal)
    throw new Error('Expected abort')
  } catch (error: unknown) {
    expect(error).toMatchObject({ name: 'TelegramApiError', kind: 'abort', method: 'getUpdates' })
    expect((error as Error).message).not.toContain('123:TEST_TOKEN')
  }
})

test('aborting while reading the response is also classified as cancellation', async () => {
  const controller = new AbortController()
  const response = Object.assign(new Response(null, { status: 200 }), {
    json: async (): Promise<unknown> => {
      controller.abort()
      throw new DOMException('aborted 123:TEST_TOKEN', 'AbortError')
    },
  })
  const api = createTelegramApi({ token: '123:TEST_TOKEN', fetch: async () => response })

  try {
    await api.getUpdates({}, controller.signal)
    throw new Error('Expected abort')
  } catch (error: unknown) {
    expect(error).toMatchObject({ name: 'TelegramApiError', kind: 'abort', method: 'getUpdates' })
    expect((error as Error).message).not.toContain('123:TEST_TOKEN')
  }
})

test('a response-body network failure is not mislabeled as malformed JSON', async () => {
  const response = Object.assign(new Response(null, { status: 200 }), {
    json: async (): Promise<unknown> => { throw new TypeError('socket lost for bot123:TEST_TOKEN') },
  })
  const api = createTelegramApi({ token: '123:TEST_TOKEN', fetch: async () => response })

  try {
    await api.getMe()
    throw new Error('Expected network error')
  } catch (error: unknown) {
    expect(error).toMatchObject({ name: 'TelegramApiError', kind: 'network', method: 'getMe', status: 200 })
    expect((error as Error).message).not.toContain('123:TEST_TOKEN')
  }
})
