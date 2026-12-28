import { describe, expect, test } from 'bun:test'
import { pollUpdates } from '@/telegram/updates/poll-updates'
import type { IUpdate } from '@/telegram/auth/update-types'

describe('pollUpdates', () => {
  test('uses explicit update types, handles in order and advances only after handling', async () => {
    const requests: Array<{ offset?: number; allowed_updates: string[] }> = []
    const handled: number[] = []
    const abort = new AbortController()
    const api = {
      getUpdates: async (request: { offset?: number; allowed_updates: string[] }): Promise<unknown[]> => {
        requests.push(request)
        if (requests.length === 1) return [{ update_id: 20 }, { update_id: 21 }]
        abort.abort()
        return []
      },
    }
    await pollUpdates(api, async (update: IUpdate) => { handled.push(update.update_id) }, abort.signal)
    expect(handled).toEqual([20, 21])
    expect(requests[0]?.allowed_updates).toEqual(['message', 'callback_query', 'widget_query', 'stopped_message_generation'])
    expect(requests[1]?.offset).toBe(22)
  })

  test('does not advance past a handler failure and reports via injected logger', async () => {
    const offsets: Array<number | undefined> = []
    const errors: string[] = []
    const abort = new AbortController()
    let attempts = 0
    const api = {
      getUpdates: async (request: { offset?: number }): Promise<unknown[]> => {
        offsets.push(request.offset)
        if (++attempts === 1) return [{ update_id: 30 }]
        abort.abort()
        return []
      },
    }
    await pollUpdates(
      api,
      async () => { throw new Error('fail') },
      abort.signal,
      async () => {},
      { error: (message: string) => { errors.push(message) } },
    )
    expect(offsets).toEqual([undefined, undefined])
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain('Telegram polling or update handling failed')
  })

  test('a slow first topic does not block a different topic', async () => {
    const abort = new AbortController()
    const seen: number[] = []
    let release = () => {}
    const firstWait = new Promise<void>((resolve) => { release = resolve })
    let calls = 0
    const message = (id: number) => ({ update_id: id, message: { message_id: id, message_thread_id: id, chat: { id: 77, type: 'private' }, from: { id: 77, is_bot: false }, text: 'x' } })
    const api = {
      getUpdates: async (): Promise<unknown[]> => {
        if (++calls === 1) return [message(1), message(2)]
        abort.abort()
        return []
      },
    }
    await pollUpdates(api, async (update) => {
      seen.push(update.update_id)
      if (update.update_id === 1) await firstWait
      else release()
    }, abort.signal)
    expect(seen).toEqual([1, 2])
  })

  test('stops and callback answers bypass slow topic processing', async () => {
    const abort = new AbortController()
    const seen: number[] = []
    let release = () => {}
    const wait = new Promise<void>((resolve) => { release = resolve })
    let calls = 0
    const chat = { id: 77, type: 'private' }
    const api = {
      getUpdates: async (): Promise<unknown[]> => {
        if (++calls === 1) return [
          { update_id: 1, message: { message_id: 1, message_thread_id: 9, chat, from: { id: 77, is_bot: false }, text: 'x' } },
          { update_id: 2, stopped_message_generation: { chat, message_thread_id: 9, draft_id: 4 } },
        ]
        abort.abort()
        return []
      },
    }
    await pollUpdates(api, async (update) => {
      seen.push(update.update_id)
      if (update.update_id === 1) await wait
      else release()
    }, abort.signal)
    expect(seen).toEqual([1, 2])
  })
})
