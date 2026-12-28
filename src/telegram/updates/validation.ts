import type { IChat, IFileAttachment, IPhotoSize, IUser } from '@/telegram/auth/update-types'

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

export function isUser(value: unknown): value is IUser {
  return isRecord(value) && isId(value.id) && typeof value.is_bot === 'boolean'
}

export function isChat(value: unknown): value is IChat {
  return isRecord(value) && typeof value.id === 'number' && Number.isSafeInteger(value.id)
    && (value.type === 'private' || value.type === 'group' || value.type === 'supergroup' || value.type === 'channel')
}

export function isOptionalThreadId(value: unknown): boolean {
  return value === undefined || isId(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isOptionalFileSize(value: unknown): boolean {
  return value === undefined || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
}

export function isPhotoSizeArray(value: unknown): value is IPhotoSize[] {
  return Array.isArray(value) && value.length > 0 && value.every((item) => (
    isRecord(item)
    && isNonEmptyString(item.file_id)
    && isNonEmptyString(item.file_unique_id)
    && isId(item.width)
    && isId(item.height)
    && isOptionalFileSize(item.file_size)
  ))
}

export function isFileAttachment(value: unknown): value is IFileAttachment {
  return isRecord(value)
    && isNonEmptyString(value.file_id)
    && isNonEmptyString(value.file_unique_id)
    && (value.file_name === undefined || typeof value.file_name === 'string')
    && (value.mime_type === undefined || typeof value.mime_type === 'string')
    && isOptionalFileSize(value.file_size)
}
