import type { IHubDeepLinkTarget } from '@/hub/sync/hub-event-bus'
import type { ISendDocumentParams, ISendPhotoParams } from '@/telegram/api/media'
import type { ISendMessageParams, ISendRichMessageParams } from '@/telegram/api/types'

export interface IDeliveryApi {
  sendRichMessage(params: ISendRichMessageParams): Promise<unknown>
  sendMessage(params: ISendMessageParams): Promise<unknown>
  sendPhoto?: (params: ISendPhotoParams) => Promise<unknown>
  sendDocument?: (params: ISendDocumentParams) => Promise<unknown>
}

export interface IDeliveryOptions {
  workspacePath?: string
  hubTargets?: IHubDeepLinkTarget[]
}

export type TWidgetDeliverer = (input: {
  threadId: number | null
  workspacePath: string
  rawSpec: string
  caption?: string
}) => Promise<{ ok: boolean; error?: string }>

export type TTaskDeliverer = (input: {
  threadId: number | null
  workspacePath: string
  rawSpec: string
}) => Promise<void>

export type TAskDeliverer = (input: {
  threadId: number | null
  rawSpec: string
}) => Promise<void>

export interface IDeliveryHandlers {
  deliverWidget?: TWidgetDeliverer
  deliverTask?: TTaskDeliverer
  deliverAsk?: TAskDeliverer
  hubPublicUrl?: string
}

export interface IDelivery {
  send(threadId: number | null, text: string, options?: IDeliveryOptions): Promise<void>
}
