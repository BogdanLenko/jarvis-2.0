import { expect, test } from 'bun:test'
import { createTelegramApi } from '@/telegram/api'

test('invalid Telegram envelope cannot be mistaken for a result', async () => {
  for (const body of [null, [], { result: true }, { ok: 'true', result: true }, { ok: true }]) {
    const api = createTelegramApi({ token: '123:TEST_TOKEN', fetch: async () => Response.json(body) })
    try {
      await api.getMe()
      throw new Error('Expected parse error')
    } catch (error: unknown) {
      expect(error).toMatchObject({ name: 'TelegramApiError', kind: 'parse', method: 'getMe', status: 200 })
      expect((error as Error).message).not.toContain('123:TEST_TOKEN')
    }
  }
})
