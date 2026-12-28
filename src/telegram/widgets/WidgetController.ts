import { renderWidgetPng } from '@/telegram/widgets/export'
import {
  WidgetStateStore, decodeCompactState, encodeCompactState,
  extractInitialState, generateWidgetId, parseWidgetQueryData,
} from '@/telegram/widgets/store'
import { buildWidgetHtml } from '@/telegram/widgets/templates'
import { parseWidgetSpec, validateWidgetHtml } from '@/telegram/widgets/validate-widget'
import type {
  IStoredWidgetRecord, IWidgetQueryHandler, TChartWidgetSpec, TWidgetApi, TWidgetStateMap,
} from '@/telegram/widgets/widget-types'
import type { IWidgetQuery } from '@/telegram/auth/update-types'

export interface IDeliverWidgetInput { threadId: number | null; workspacePath: string; rawSpec: string | unknown; caption?: string }
export interface IWidgetDeliveryResult { ok: boolean; mode: 'widget' | 'png_fallback' | 'failed'; widgetId?: string; messageId?: number; error?: string }
export interface IWidgetControllerOptions {
  api: TWidgetApi; chatId: number; store: WidgetStateStore
  rasterize?: (svg: string) => Promise<Uint8Array>; onError?: (error: unknown) => void
}

const WIDGETS_DISABLED_CODE = 'INPUT_MEDIA_WIDGET_NOT_ALLOWED'

function buildTarget(chatId: number, threadId: number | null | undefined): { chat_id: number; message_thread_id?: number } {
  return threadId === null || threadId === undefined ? { chat_id: chatId } : { chat_id: chatId, message_thread_id: threadId }
}

export class WidgetController implements IWidgetQueryHandler {
  private readonly api: TWidgetApi
  private readonly chatId: number
  private readonly store: WidgetStateStore
  private readonly rasterize?: (svg: string) => Promise<Uint8Array>
  private readonly onError?: (error: unknown) => void

  constructor(options: IWidgetControllerOptions) {
    this.api = options.api
    this.chatId = options.chatId
    this.store = options.store
    this.rasterize = options.rasterize
    this.onError = options.onError
  }

  private async saveRecord(
    widgetId: string, spec: TChartWidgetSpec, state: TWidgetStateMap,
    workspacePath: string, threadId: number | null, messageId: number,
  ): Promise<void> {
    const record: IStoredWidgetRecord = {
      id: widgetId, chatId: this.chatId,
      ...(threadId !== null ? { messageThreadId: threadId } : {}),
      messageId, workspacePath, spec, state, updatedAt: new Date().toISOString(),
    }
    await this.store.save(record)
  }

  private async sendPngFallback(
    widgetId: string, spec: TChartWidgetSpec, state: TWidgetStateMap,
    workspacePath: string, threadId: number | null, caption?: string, reason?: string,
  ): Promise<IWidgetDeliveryResult> {
    try {
      const png = await renderWidgetPng({ widgetId, spec, state, workspacePath, rasterize: this.rasterize })
      const target = buildTarget(this.chatId, threadId)
      const file = { fileName: png.fileName, data: png.data, mimeType: 'image/png' }
      const baseCaption = caption ?? spec.title
      const isExpectedBlock = Boolean(reason?.includes(WIDGETS_DISABLED_CODE))
      const captionText = reason && !isExpectedBlock
        ? `${baseCaption}\n⚠️ Telegram Widget недоступен (${reason.slice(0, 160)}) — отправлен PNG.`
        : baseCaption
      const msg = await this.api.sendPhoto({ ...target, photo: file, caption: captionText })
        .catch(() => this.api.sendDocument({ ...target, document: file, caption: captionText }))
      await this.saveRecord(widgetId, spec, state, workspacePath, threadId, msg.message_id)
      return { ok: true, mode: 'png_fallback', widgetId, messageId: msg.message_id }
    } catch (error: unknown) {
      this.onError?.(error)
      return { ok: false, mode: 'failed', widgetId, error: error instanceof Error ? error.message : String(error) }
    }
  }

  async deliverWidget(input: IDeliverWidgetInput): Promise<IWidgetDeliveryResult> {
    const parsed = parseWidgetSpec(input.rawSpec)
    if (!parsed.ok) {
      this.onError?.(new Error(`Invalid widget spec: ${parsed.error}`))
      return { ok: false, mode: 'failed', error: parsed.error }
    }
    const spec = parsed.spec
    const widgetId = generateWidgetId()
    const state = extractInitialState(spec)
    const built = buildWidgetHtml(widgetId, spec, state)
    const validation = validateWidgetHtml(built.html)
    if (!validation.ok) {
      const reason = validation.error ?? 'validation failed'
      this.onError?.(new Error(`Widget validation failed (${validation.compressedBytes}B): ${reason}`))
      return this.sendPngFallback(widgetId, spec, state, input.workspacePath, input.threadId, input.caption, reason)
    }
    try {
      const sent = await this.api.sendWidget({
        ...buildTarget(this.chatId, input.threadId),
        html: built.html, height: built.height, chat_data: encodeCompactState(spec, state),
        caption: input.caption ?? spec.title, allow_queries: true,
      })
      await this.saveRecord(widgetId, spec, state, input.workspacePath, input.threadId, sent.message_id)
      return { ok: true, mode: 'widget', widgetId, messageId: sent.message_id }
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error)
      this.onError?.(error)
      return this.sendPngFallback(widgetId, spec, state, input.workspacePath, input.threadId, input.caption, reason)
    }
  }

  async handleWidgetQuery(query: IWidgetQuery): Promise<void> {
    const parsed = parseWidgetQueryData(query.data)
    if (!parsed) { await this.api.answerWidgetQuery({ widget_query_id: query.id }).catch(() => {}); return }
    const record = await this.store.getById(parsed.widgetId)
    const isOwner = record !== null
      && (query.chat === undefined || record.chatId === query.chat.id)
      && (record.messageId === undefined || query.message_id === undefined || record.messageId === query.message_id)
    if (!record || !isOwner) { await this.api.answerWidgetQuery({ widget_query_id: query.id }).catch(() => {}); return }
    const nextState = decodeCompactState(record.spec, parsed.values, record.state)
    await this.store.updateState(record.id, nextState)
    if (parsed.kind === 'sync') {
      await this.api.editMessageWidgetData({
        chat_id: record.chatId, ...(record.messageId !== undefined ? { message_id: record.messageId } : {}),
        chat_data: encodeCompactState(record.spec, nextState),
      }).catch(() => {})
      await this.api.answerWidgetQuery({ widget_query_id: query.id }).catch(() => {})
      return
    }
    try {
      const png = await renderWidgetPng({ widgetId: record.id, spec: record.spec, state: nextState, workspacePath: record.workspacePath, rasterize: this.rasterize })
      await this.api.sendDocument({
        ...buildTarget(record.chatId, record.messageThreadId),
        document: { fileName: png.fileName, data: png.data, mimeType: 'image/png' }, caption: record.spec.title,
      })
      await this.api.answerWidgetQuery({ widget_query_id: query.id, data: 'ok' }).catch(() => {})
    } catch (error: unknown) {
      this.onError?.(error)
      await this.api.answerWidgetQuery({ widget_query_id: query.id, data: 'err' }).catch(() => {})
    }
  }
}
