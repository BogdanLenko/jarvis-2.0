import { describe, expect, test } from 'bun:test'
import { authorizeUpdate } from '@/telegram/auth/authorize-update'

const allowedUserId = 1234567890123
const chat = { id: allowedUserId, type: 'private' as const }
const from = { id: allowedUserId, is_bot: false }

describe('authorizeUpdate', () => {
  test('allows only the configured human in the configured private chat', () => {
    expect(authorizeUpdate({ update_id: 1, message: { message_id: 1, chat, from } }, allowedUserId)).toEqual({ chatId: allowedUserId })
    expect(authorizeUpdate({ update_id: 2, message: { message_id: 1, chat, from: { ...from, id: 9 } } }, allowedUserId)).toBeNull()
    expect(authorizeUpdate({ update_id: 3, message: { message_id: 1, chat: { ...chat, type: 'group' }, from } }, allowedUserId)).toBeNull()
    expect(authorizeUpdate({ update_id: 4, message: { message_id: 1, chat: { ...chat, id: 9 }, from } }, allowedUserId)).toBeNull()
  })

  test('fails closed for missing sender and bot senders', () => {
    expect(authorizeUpdate({ update_id: 1, message: { message_id: 1, chat } }, allowedUserId)).toBeNull()
    expect(authorizeUpdate({ update_id: 1, message: { message_id: 1, chat, from: { ...from, is_bot: true } } }, allowedUserId)).toBeNull()
  })

  test('validates callback sender and originating private message', () => {
    const message = { message_id: 3, chat, message_thread_id: 22 }
    expect(authorizeUpdate({ update_id: 1, callback_query: { id: 'q', from, message } }, allowedUserId)).toEqual({ chatId: allowedUserId })
    expect(authorizeUpdate({ update_id: 2, callback_query: { id: 'q', from } }, allowedUserId)).toBeNull()
    expect(authorizeUpdate({ update_id: 3, callback_query: { id: 'q', from: { ...from, id: 4 }, message } }, allowedUserId)).toBeNull()
  })

  test('validates widget sender and chat and rejects inline queries', () => {
    const widget_query = { id: 'w', from, chat, message_id: 1, data: 'a' }
    expect(authorizeUpdate({ update_id: 1, widget_query }, allowedUserId)).toEqual({ chatId: allowedUserId })
    expect(authorizeUpdate({ update_id: 1, widget_query: { ...widget_query, chat: undefined } }, allowedUserId)).toBeNull()
  })

  test('accepts a stop only for an owned active draft', () => {
    const stop = { chat, message_thread_id: 99, draft_id: 77 }
    expect(authorizeUpdate({ update_id: 1, stopped_message_generation: stop }, allowedUserId)).toBeNull()
    expect(authorizeUpdate({ update_id: 1, stopped_message_generation: stop }, allowedUserId, (candidate) => candidate.draft_id === 77)).toEqual({ chatId: allowedUserId })
    expect(authorizeUpdate({ update_id: 1, stopped_message_generation: { ...stop, chat: { ...chat, id: 5 } } }, allowedUserId, () => true)).toBeNull()
  })
})
