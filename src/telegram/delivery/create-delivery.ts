import { readFile } from 'node:fs/promises'
import type { IInputRichMessageMedia, IUploadFile } from '@/telegram/api/media'
import type { ITelegramInlineKeyboardMarkup } from '@/telegram/api/types'
import type { IDelivery, IDeliveryApi, IDeliveryHandlers, IDeliveryOptions, TWidgetDeliverer } from '@/telegram/delivery/delivery-types'
import { buildHubReplyEnhancement, extractHubLinkTags } from '@/telegram/delivery/hub-links'
import {
  extractAskBlocks, extractTaskBlocks, extractWidgetBlocks, prepareOutgoingMedia,
  type IOutgoingDocument, type IOutgoingPhoto,
} from '@/telegram/delivery/rich-media'

const MAX_PLAIN_MESSAGE_LENGTH = 4096
const HIGH_SURROGATE_START = 0xd800
const HIGH_SURROGATE_END = 0xdbff
const LOW_SURROGATE_START = 0xdc00
const LOW_SURROGATE_END = 0xdfff

function isSurrogateSplit(text: string, index: number): boolean {
  if (index <= 0 || index >= text.length) return false
  const prev = text.charCodeAt(index - 1)
  const next = text.charCodeAt(index)
  return prev >= HIGH_SURROGATE_START && prev <= HIGH_SURROGATE_END && next >= LOW_SURROGATE_START && next <= LOW_SURROGATE_END
}

function chunkPlainText(text: string): string[] {
  if (text.length <= MAX_PLAIN_MESSAGE_LENGTH) return [text]
  const chunks: string[] = []
  let offset = 0
  while (offset < text.length) {
    let end = Math.min(offset + MAX_PLAIN_MESSAGE_LENGTH, text.length)
    if (isSurrogateSplit(text, end)) end -= 1
    chunks.push(text.slice(offset, end))
    offset = end
  }
  return chunks
}

async function sendTextWithFallback(
  api: IDeliveryApi,
  target: { chat_id: number; message_thread_id?: number },
  text: string,
  replyMarkup?: ITelegramInlineKeyboardMarkup,
): Promise<void> {
  if (!text.trim() && !replyMarkup) return
  const payloadText = text.trim() ? text : 'Открыть в Studio:'
  const markupField = replyMarkup ? { reply_markup: replyMarkup } : {}
  try {
    await api.sendRichMessage({ ...target, rich_message: { markdown: payloadText }, ...markupField })
  } catch {
    const chunks = chunkPlainText(payloadText)
    for (let index = 0; index < chunks.length; index++) {
      const isLast = index === chunks.length - 1
      await api.sendMessage({ ...target, text: chunks[index]!, ...(isLast ? markupField : {}) })
    }
  }
}

async function sendPhotosFallback(
  api: IDeliveryApi,
  target: { chat_id: number; message_thread_id?: number },
  photos: IOutgoingPhoto[],
): Promise<void> {
  for (const photo of photos) {
    const data = new Uint8Array(await readFile(photo.absolutePath))
    const file: IUploadFile = { fileName: photo.fileName, data, mimeType: photo.mimeType }
    if (api.sendPhoto) {
      try {
        await api.sendPhoto({ ...target, photo: file, ...(photo.caption ? { caption: photo.caption } : {}) })
        continue
      } catch {
        // Fallback to document upload if sendPhoto fails
      }
    }
    if (api.sendDocument) {
      await api.sendDocument({ ...target, document: file, ...(photo.caption ? { caption: photo.caption } : {}) })
    }
  }
}

async function sendDocuments(
  api: IDeliveryApi,
  target: { chat_id: number; message_thread_id?: number },
  documents: IOutgoingDocument[],
): Promise<void> {
  if (!api.sendDocument) return
  for (const doc of documents) {
    try {
      const data = new Uint8Array(await readFile(doc.absolutePath))
      await api.sendDocument({
        ...target,
        document: { fileName: doc.fileName, data, mimeType: doc.mimeType },
        ...(doc.caption ? { caption: doc.caption } : {}),
      })
    } catch {
      await api.sendMessage({ ...target, text: `Не удалось отправить файл: ${doc.fileName}` })
    }
  }
}

export function createDelivery(api: IDeliveryApi, chatId: number, extras?: TWidgetDeliverer | IDeliveryHandlers): IDelivery {
  const handlers: IDeliveryHandlers = typeof extras === 'function' ? { deliverWidget: extras } : (extras ?? {})
  return {
    async send(threadId: number | null, text: string, options?: IDeliveryOptions): Promise<void> {
      const target = threadId === null ? { chat_id: chatId } : { chat_id: chatId, message_thread_id: threadId }
      const askPass = handlers.deliverAsk ? extractAskBlocks(text) : { cleanedText: text, asks: [] }
      const hubPass = extractHubLinkTags(askPass.cleanedText)
      const hubTargets = [...hubPass.targets, ...(options?.hubTargets ?? [])]
      const hubExtra = buildHubReplyEnhancement(handlers.hubPublicUrl, hubTargets)
      const withFooter = (body: string): string => hubExtra.footerMarkdown ? (body.trim() ? `${body}\n\n${hubExtra.footerMarkdown}` : hubExtra.footerMarkdown) : body
      const markupField = hubExtra.replyMarkup ? { reply_markup: hubExtra.replyMarkup } : {}

      if (!options?.workspacePath) {
        await sendTextWithFallback(api, target, withFooter(hubPass.cleanedText), hubExtra.replyMarkup)
        for (const rawSpec of askPass.asks) await handlers.deliverAsk?.({ threadId, rawSpec })
        return
      }
      const taskPass = handlers.deliverTask ? extractTaskBlocks(hubPass.cleanedText) : { cleanedText: hubPass.cleanedText, tasks: [] }
      const widgetPass = handlers.deliverWidget ? await extractWidgetBlocks(taskPass.cleanedText, options.workspacePath) : { cleanedText: taskPass.cleanedText, widgets: [] }
      const prepared = await prepareOutgoingMedia(widgetPass.cleanedText, options.workspacePath)
      const richBody = withFooter(prepared.richMarkdown)
      const fallbackBody = withFooter(prepared.fallbackMarkdown)
      if (prepared.photos.length === 0) {
        await sendTextWithFallback(api, target, richBody, hubExtra.replyMarkup)
      } else {
        try {
          const media: IInputRichMessageMedia[] = []
          const attachments: IUploadFile[] = []
          for (const photo of prepared.photos) {
            const data = new Uint8Array(await readFile(photo.absolutePath))
            media.push({ id: photo.id, media: { type: 'photo', media: `attach://${photo.id}` } })
            attachments.push({ fieldName: photo.id, fileName: photo.fileName, data, mimeType: photo.mimeType })
          }
          await api.sendRichMessage({ ...target, rich_message: { markdown: richBody, media }, attachments, ...markupField })
        } catch {
          await sendTextWithFallback(api, target, fallbackBody, hubExtra.replyMarkup)
          await sendPhotosFallback(api, target, prepared.photos)
        }
      }
      await sendDocuments(api, target, prepared.documents)
      for (const widget of widgetPass.widgets) await handlers.deliverWidget?.({ threadId, workspacePath: options.workspacePath, rawSpec: widget.rawSpec, caption: widget.caption })
      for (const rawSpec of taskPass.tasks) await handlers.deliverTask?.({ threadId, workspacePath: options.workspacePath, rawSpec })
      for (const rawSpec of askPass.asks) await handlers.deliverAsk?.({ threadId, rawSpec })
    },
  }
}
