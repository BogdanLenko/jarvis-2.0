import type { IUploadFile } from '@/telegram/api/media/media-types'
import { TelegramApiError } from '@/telegram/api/TelegramApiError'
import type { ISendRichMessageParams, TTelegramFetch } from '@/telegram/api/types'

export const MAX_TELEGRAM_DOWNLOAD_BYTES = 20 * 1024 * 1024

function toBlob(file: IUploadFile): Blob {
  const copy = new Uint8Array(file.data.byteLength)
  copy.set(file.data)
  return new Blob([copy], { type: file.mimeType })
}

export function isUploadFile(value: IUploadFile | string): value is IUploadFile {
  return typeof value !== 'string'
}

export function buildRichMessageFormData(params: ISendRichMessageParams): FormData {
  const form = new FormData()
  form.append('chat_id', String(params.chat_id))
  if (params.message_thread_id !== undefined) {
    form.append('message_thread_id', String(params.message_thread_id))
  }
  form.append('rich_message', JSON.stringify(params.rich_message))
  if (params.reply_markup !== undefined) {
    form.append('reply_markup', JSON.stringify(params.reply_markup))
  }
  for (const attachment of params.attachments ?? []) {
    form.append(attachment.fieldName ?? attachment.fileName, toBlob(attachment), attachment.fileName)
  }
  return form
}

export function buildSingleFileFormData(
  field: 'photo' | 'document',
  params: { chat_id: number | string; message_thread_id?: number; caption?: string; file: IUploadFile },
): FormData {
  const form = new FormData()
  form.append('chat_id', String(params.chat_id))
  if (params.message_thread_id !== undefined) {
    form.append('message_thread_id', String(params.message_thread_id))
  }
  if (params.caption !== undefined) {
    form.append('caption', params.caption)
  }
  form.append(field, toBlob(params.file), params.file.fileName)
  return form
}

function sanitizeTelegramFilePath(filePath: string): string {
  const trimmed = filePath.replace(/^\/+/, '')
  const segments = trimmed.split('/')
  if (!trimmed || segments.some((segment) => segment.length === 0 || segment === '.' || segment === '..')) {
    throw new TelegramApiError({
      kind: 'parse',
      method: 'downloadFile',
      message: 'Telegram downloadFile: invalid file path',
    })
  }
  return trimmed
}

export async function downloadTelegramFile(
  endpoint: string,
  token: string,
  filePath: string,
  request: TTelegramFetch,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const cleanPath = sanitizeTelegramFilePath(filePath)
  let response: Response
  try {
    response = await request(`${endpoint}/file/bot${token}/${cleanPath}`, {
      method: 'GET',
      ...(signal ? { signal } : {}),
    })
  } catch {
    if (signal?.aborted) {
      throw new TelegramApiError({ kind: 'abort', method: 'downloadFile', message: 'Telegram downloadFile: request aborted' })
    }
    throw new TelegramApiError({ kind: 'network', method: 'downloadFile', message: 'Telegram downloadFile: network request failed' })
  }
  if (!response.ok) {
    throw new TelegramApiError({
      kind: 'http',
      method: 'downloadFile',
      status: response.status,
      message: `Telegram downloadFile: HTTP ${response.status}`,
    })
  }
  const declaredLength = Number(response.headers.get('content-length') ?? '0')
  if (Number.isFinite(declaredLength) && declaredLength > MAX_TELEGRAM_DOWNLOAD_BYTES) {
    throw new TelegramApiError({
      kind: 'api',
      method: 'downloadFile',
      message: 'Telegram downloadFile: file exceeds 20 MiB limit',
    })
  }
  let buffer: ArrayBuffer
  try {
    buffer = await response.arrayBuffer()
  } catch {
    if (signal?.aborted) {
      throw new TelegramApiError({ kind: 'abort', method: 'downloadFile', message: 'Telegram downloadFile: request aborted' })
    }
    throw new TelegramApiError({ kind: 'network', method: 'downloadFile', message: 'Telegram downloadFile: network response failed' })
  }
  if (buffer.byteLength > MAX_TELEGRAM_DOWNLOAD_BYTES) {
    throw new TelegramApiError({
      kind: 'api',
      method: 'downloadFile',
      message: 'Telegram downloadFile: file exceeds 20 MiB limit',
    })
  }
  return new Uint8Array(buffer)
}
