import { describe, expect, test } from 'bun:test'
import { parseUpdate } from '@/telegram/updates/parse-update'

describe('parseUpdate', () => {
  test('accepts an authorized-looking message without inventing sender fields', () => {
    const update = { update_id: 1, message: { message_id: 3, chat: { id: 77, type: 'private' as const }, from: { id: 77, is_bot: false }, text: 'hi' } }
    expect(parseUpdate(update)).toEqual(update)
  })

  test('rejects malformed IDs, ambiguous updates, and malformed event fields', () => {
    expect(parseUpdate({ update_id: '1' })).toBeNull()
    expect(parseUpdate({ update_id: 1, message: { message_id: 1, chat: { id: 1, type: 'private' }, from: { id: '1', is_bot: false } } })).toBeNull()
    expect(parseUpdate({ update_id: 1, message: {}, callback_query: {} })).toBeNull()
    expect(parseUpdate({ update_id: 1, stopped_message_generation: { chat: { id: 1, type: 'private' }, draft_id: 0 } })).toBeNull()
    expect(parseUpdate({ update_id: 1, widget_query: { id: 'x', from: { id: 1, is_bot: false }, data: 8 } })).toBeNull()
  })

  test('allows unknown updates as an ignored empty envelope', () => {
    expect(parseUpdate({ update_id: 9, edited_message: {} })).toEqual({ update_id: 9 })
  })

  test('accepts valid photo, document, voice, and media_group_id and rejects malformed media', () => {
    const photoUpdate = {
      update_id: 10,
      message: {
        message_id: 5,
        chat: { id: 77, type: 'private' as const },
        from: { id: 77, is_bot: false },
        caption: 'Plot',
        media_group_id: 'grp-1',
        photo: [{ file_id: 'p1', file_unique_id: 'u1', width: 800, height: 600, file_size: 1234 }],
      },
    }
    expect(parseUpdate(photoUpdate)).toEqual(photoUpdate)

    const docUpdate = {
      update_id: 11,
      message: {
        message_id: 6,
        chat: { id: 77, type: 'private' as const },
        from: { id: 77, is_bot: false },
        document: { file_id: 'd1', file_unique_id: 'u2', file_name: 'data.xlsx', mime_type: 'application/vnd.ms-excel', file_size: 2048 },
        voice: { file_id: 'v1', file_unique_id: 'u3', mime_type: 'audio/ogg' },
      },
    }
    expect(parseUpdate(docUpdate)).toEqual(docUpdate)

    expect(parseUpdate({ update_id: 12, message: { message_id: 7, chat: { id: 77, type: 'private' }, photo: [] } })).toBeNull()
    expect(parseUpdate({ update_id: 13, message: { message_id: 8, chat: { id: 77, type: 'private' }, document: { file_id: '', file_unique_id: 'u' } } })).toBeNull()
    expect(parseUpdate({ update_id: 14, message: { message_id: 9, chat: { id: 77, type: 'private' }, caption: 42 } })).toBeNull()
  })
})
