import type { ITelegramForumTopic } from '@/telegram/api/types'

export interface ITopicApi {
  createTopic(chatId: number, name: string): Promise<number>
  editTopic(chatId: number, threadId: number, name: string): Promise<void>
}

export type TEnsureWorkspace = (botId: number, chatId: number, threadId: number | null) => Promise<string>

export interface IForumTopicTelegramApi {
  createForumTopic(params: { chat_id: number; name: string }): Promise<ITelegramForumTopic>
  editForumTopic(params: { chat_id: number; message_thread_id: number; name: string }): Promise<true>
}

export function createTopicApi(api: IForumTopicTelegramApi): ITopicApi {
  return {
    async createTopic(chatId: number, name: string): Promise<number> {
      const topic = await api.createForumTopic({ chat_id: chatId, name })
      return topic.message_thread_id
    },
    async editTopic(chatId: number, threadId: number, name: string): Promise<void> {
      await api.editForumTopic({ chat_id: chatId, message_thread_id: threadId, name })
    },
  }
}
