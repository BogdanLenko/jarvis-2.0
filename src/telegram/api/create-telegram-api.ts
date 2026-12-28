import {
  buildRichMessageFormData,
  buildSingleFileFormData,
  downloadTelegramFile,
  isUploadFile,
  type ITelegramFile,
} from '@/telegram/api/media'
import type { ITelegramApi, ITelegramApiOptions, ITelegramForumTopic, ITelegramMessage, ITelegramUpdate, ITelegramUser } from './types'
import type { ITelegramResponseParameters } from './error-types'
import { TelegramApiError } from './TelegramApiError'

export function createTelegramApi({ token, baseUrl = 'https://api.telegram.org', fetch: request = globalThis.fetch }: ITelegramApiOptions): ITelegramApi {
  const endpoint = baseUrl.replace(/\/+$/, '')
  async function call<TResult>(method: string, params: object | FormData, signal?: AbortSignal): Promise<TResult> {
    const isMultipart = params instanceof FormData
    let response: Response
    try {
      response = await request(`${endpoint}/bot${token}/${method}`, {
        method: 'POST',
        ...(isMultipart ? {} : { headers: { 'Content-Type': 'application/json' } }),
        body: isMultipart ? params : JSON.stringify(params),
        ...(signal ? { signal } : {}),
      })
    } catch {
      if (signal?.aborted) {
        throw new TelegramApiError({ kind: 'abort', method, message: `Telegram ${method}: request aborted` })
      }
      throw new TelegramApiError({ kind: 'network', method, message: `Telegram ${method}: network request failed` })
    }
    let body: unknown
    try {
      body = await response.json() as unknown
    } catch (error: unknown) {
      if (signal?.aborted) {
        throw new TelegramApiError({ kind: 'abort', method, message: `Telegram ${method}: request aborted` })
      }
      if (!response.ok) {
        throw new TelegramApiError({
          kind: 'http', method, status: response.status,
          message: `Telegram ${method}: HTTP ${response.status}`,
        })
      }
      if (!(error instanceof SyntaxError)) {
        throw new TelegramApiError({
          kind: 'network', method, status: response.status,
          message: `Telegram ${method}: network response failed`,
        })
      }
      throw new TelegramApiError({
        kind: 'parse', method, status: response.status,
        message: `Telegram ${method}: invalid JSON response`,
      })
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body) || !('ok' in body) ||
        (body.ok !== true && body.ok !== false) || (body.ok === true && !('result' in body))) {
      throw new TelegramApiError({
        kind: response.ok ? 'parse' : 'http', method, status: response.status,
        message: response.ok ? `Telegram ${method}: invalid JSON envelope` : `Telegram ${method}: HTTP ${response.status}`,
      })
    }
    if (body.ok === false) {
      const parameters: ITelegramResponseParameters = {}
      const rawParameters = 'parameters' in body && typeof body.parameters === 'object' && body.parameters !== null
        ? body.parameters as Record<string, unknown> : undefined
      if (typeof rawParameters?.retry_after === 'number') parameters.retry_after = rawParameters.retry_after
      if (typeof rawParameters?.migrate_to_chat_id === 'number') parameters.migrate_to_chat_id = rawParameters.migrate_to_chat_id
      const description = 'description' in body && typeof body.description === 'string' ? body.description : 'API error'
      const errorCode = 'error_code' in body && typeof body.error_code === 'number' ? body.error_code : undefined
      throw new TelegramApiError({
        kind: 'api',
        method,
        status: response.status,
        errorCode,
        message: `Telegram ${method}: ${description.split(token).join('[REDACTED]')}`,
        parameters,
      })
    }
    if (!response.ok) {
      throw new TelegramApiError({
        kind: 'http', method, status: response.status,
        message: `Telegram ${method}: HTTP ${response.status}`,
      })
    }
    if (!('result' in body)) {
      throw new TelegramApiError({ kind: 'parse', method, status: response.status, message: `Telegram ${method}: invalid JSON envelope` })
    }
    return body.result as TResult
  }

  return {
    getMe: () => call<ITelegramUser>('getMe', {}),
    getUpdates: (params, signal) => call<ITelegramUpdate[]>('getUpdates', params, signal),
    createForumTopic: (params) => call<ITelegramForumTopic>('createForumTopic', params),
    editForumTopic: (params) => call<true>('editForumTopic', params),
    sendRichMessage: (params) => {
      if (params.attachments && params.attachments.length > 0) {
        return call<ITelegramMessage>('sendRichMessage', buildRichMessageFormData(params))
      }
      const { attachments: _, ...jsonParams } = params
      return call<ITelegramMessage>('sendRichMessage', jsonParams)
    },
    sendRichMessageDraft: (params) => call<true>('sendRichMessageDraft', params),
    editMessageText: (params) => call<ITelegramMessage | true>('editMessageText', params),
    sendMessage: (params) => call<ITelegramMessage>('sendMessage', params),
    sendPhoto: (params) => isUploadFile(params.photo)
      ? call<ITelegramMessage>('sendPhoto', buildSingleFileFormData('photo', { ...params, file: params.photo }))
      : call<ITelegramMessage>('sendPhoto', params),
    sendDocument: (params) => isUploadFile(params.document)
      ? call<ITelegramMessage>('sendDocument', buildSingleFileFormData('document', { ...params, file: params.document }))
      : call<ITelegramMessage>('sendDocument', params),
    sendWidget: (params) => call<ITelegramMessage>('sendWidget', params),
    answerWidgetQuery: (params) => call<true>('answerWidgetQuery', params),
    editMessageWidgetData: (params) => call<true>('editMessageWidgetData', params),
    getFile: (params) => call<ITelegramFile>('getFile', params),
    downloadFile: (filePath, signal) => downloadTelegramFile(endpoint, token, filePath, request, signal),
    answerCallbackQuery: (params) => call<true>('answerCallbackQuery', params),
    deleteMessage: (params) => call<true>('deleteMessage', params),
    setMyCommands: (params) => call<true>('setMyCommands', params),
  }
}
