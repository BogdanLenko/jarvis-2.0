import type { ICallbackQuery } from '@/telegram/auth/update-types'
import type { ITelegramApi } from '@/telegram/api/types'
import type { IThread } from '@/threads/thread-types'

export interface IClarifyQuestion {
  question: string
  options: string[]
  allowCustom?: boolean
}

export interface IClarifyHandler {
  deliverAsk(input: { threadId: number | null; rawSpec: string }): Promise<void>
  handleCallback(query: ICallbackQuery): Promise<boolean>
  dispose(): void
}

export interface IClarifyControllerOptions {
  api: Pick<ITelegramApi, 'sendMessage' | 'sendRichMessage' | 'editMessageText' | 'answerCallbackQuery'>
  chatId: number
  resolveThread: (threadId: number | null) => Promise<IThread>
  onAnswer: (thread: IThread, answerText: string) => Promise<void>
  onError?: (error: unknown) => void
  ttlMs?: number
}
