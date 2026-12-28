import type { ISendRichMessageDraftParams } from '@/telegram/api/types'
import type { IDeliveryOptions } from '@/telegram/delivery/delivery-types'

export interface IDraftApi {
  sendRichMessageDraft(params: ISendRichMessageDraftParams): Promise<unknown>
}

export interface IDraftRegistration {
  draftId: number
  signal: AbortSignal
  unregister(): void
}

export interface IDraftSessionOptions {
  chatId: number
  threadId: number | null
  workspacePath?: string
  heartbeatMs?: number
  minIntervalMs?: number
  onInterrupt?: () => void
}

export interface IDraftSession {
  readonly draftId: number
  readonly signal: AbortSignal
  start(thinkingStatus?: string): void
  updateThinking(status: string): void
  updateText(markdown: string): void
  finish(finalText: string, extra?: Pick<IDeliveryOptions, 'hubTargets'>): Promise<void>
  fail(errorMessage: string): Promise<void>
  dispose(): void
}
