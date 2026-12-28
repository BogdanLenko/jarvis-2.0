import type { IPermissionAskedEvent } from '@/opencode/runner/event-watcher'
import type { IApprovalStore } from '@/storage/approvals'
import type { ITelegramApi } from '@/telegram/api/types'
import type { ICallbackQuery } from '@/telegram/auth/update-types'
import type { IThread } from '@/threads/thread-types'

export type TApprovalApi = Pick<ITelegramApi, 'sendRichMessage' | 'sendMessage' | 'editMessageText' | 'answerCallbackQuery'>

export interface IApprovalPermissionClient {
  permission: {
    reply(input: { sessionID: string; requestID: string; decision: 'once' | 'reject'; message?: string }): Promise<unknown>
  }
}

export interface IApprovalHandler {
  onPermissionAsked(request: IPermissionAskedEvent, thread: IThread): Promise<void>
  handleCallback(query: ICallbackQuery): Promise<boolean>
  dispose(): void
}

export interface IApprovalControllerOptions {
  api: TApprovalApi
  store: IApprovalStore
  client: IApprovalPermissionClient
  chatId: number
  ttlMs?: number
  onError?: (error: unknown) => void
}
