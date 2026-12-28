import { expect, test } from 'bun:test'
import { createTelegramApi } from '@/telegram/api'

test('Telegram rejection preserves retry_after without exposing the token', async () => {
  const token = '123:TEST_TOKEN'
  const api = createTelegramApi({
    token,
    fetch: async () => Response.json({
      ok: false,
      error_code: 429,
      description: `Too Many Requests for bot${token}`,
      parameters: { retry_after: 17, migrate_to_chat_id: -4503599627370495 },
    }, { status: 429 }),
  })

  try {
    await api.getMe()
    throw new Error('Expected Telegram rejection')
  } catch (error: unknown) {
    expect(error).toMatchObject({
      name: 'TelegramApiError',
      kind: 'api',
      method: 'getMe',
      status: 429,
      errorCode: 429,
      retryAfter: 17,
      parameters: { retry_after: 17, migrate_to_chat_id: -4503599627370495 },
    })
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toContain('Too Many Requests')
    expect((error as Error).message).not.toContain(token)
    expect((error as Error).stack).not.toContain(token)
  }
})

test('failure parameters cannot carry an injected token or unexpected data', async () => {
  const token = '123:TEST_TOKEN'
  const api = createTelegramApi({
    token,
    fetch: async () => Response.json({
      ok: false,
      error_code: 400,
      description: 'Bad request',
      parameters: { retry_after: token, migrate_to_chat_id: token, extra: token },
    }),
  })

  try {
    await api.getMe()
    throw new Error('Expected Telegram rejection')
  } catch (error: unknown) {
    expect(error).toMatchObject({ kind: 'api', errorCode: 400 })
    expect(JSON.stringify(error)).not.toContain(token)
    expect((error as { retryAfter?: unknown }).retryAfter).toBeUndefined()
  }
})
