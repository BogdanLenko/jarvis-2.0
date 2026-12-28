import { describe, expect, test } from 'bun:test'
import { createTopicApi } from '@/threads/topic-api'

describe('createTopicApi', () => {
  test('adapts createForumTopic and editForumTopic to ITopicApi', async () => {
    const created: Array<{ chat_id: number; name: string }> = []
    const edited: Array<{ chat_id: number; message_thread_id: number; name: string }> = []
    const topicApi = createTopicApi({
      createForumTopic: async (params) => {
        created.push(params)
        return { message_thread_id: 42, name: params.name, icon_color: 0 }
      },
      editForumTopic: async (params) => {
        edited.push(params)
        return true
      },
    })

    const threadId = await topicApi.createTopic(77, 'Inbox')
    await topicApi.editTopic(77, 42, 'Updated')

    expect(threadId).toBe(42)
    expect(created).toEqual([{ chat_id: 77, name: 'Inbox' }])
    expect(edited).toEqual([{ chat_id: 77, message_thread_id: 42, name: 'Updated' }])
  })
})
