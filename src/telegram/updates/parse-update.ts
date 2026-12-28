import type { ICallbackQuery, IMessage, IStoppedGeneration, IUpdate, IWidgetQuery } from '@/telegram/auth/update-types'
import { isChat, isFileAttachment, isId, isOptionalThreadId, isPhotoSizeArray, isRecord, isUser } from '@/telegram/updates/validation'

function isMessage(value: unknown): value is IMessage {
  if (!isRecord(value) || !isId(value.message_id) || !isChat(value.chat) || !isOptionalThreadId(value.message_thread_id)) return false
  if (value.from !== undefined && !isUser(value.from)) return false
  if (value.text !== undefined && typeof value.text !== 'string') return false
  if (value.caption !== undefined && typeof value.caption !== 'string') return false
  if (value.media_group_id !== undefined && typeof value.media_group_id !== 'string') return false
  if (value.photo !== undefined && !isPhotoSizeArray(value.photo)) return false
  const fileKeys = ['document', 'audio', 'video', 'voice', 'animation'] as const
  if (fileKeys.some((key) => value[key] !== undefined && !isFileAttachment(value[key]))) return false
  if (value.forum_topic_created !== undefined) {
    const topic = value.forum_topic_created
    if (!isRecord(topic) || typeof topic.name !== 'string' || (topic.is_name_implicit !== undefined && typeof topic.is_name_implicit !== 'boolean')) return false
  }
  if (value.forum_topic_edited !== undefined) {
    const topic = value.forum_topic_edited
    if (!isRecord(topic) || (topic.name !== undefined && typeof topic.name !== 'string')) return false
  }
  return true
}

function isCallback(value: unknown): value is ICallbackQuery {
  return isRecord(value) && typeof value.id === 'string' && isUser(value.from)
    && (value.message === undefined || isMessage(value.message))
    && (value.data === undefined || typeof value.data === 'string')
}

function isWidget(value: unknown): value is IWidgetQuery {
  return isRecord(value) && typeof value.id === 'string' && isUser(value.from) && typeof value.data === 'string'
    && (value.chat === undefined || isChat(value.chat)) && (value.message_id === undefined || isId(value.message_id))
}

function isStop(value: unknown): value is IStoppedGeneration {
  return isRecord(value) && isChat(value.chat) && isId(value.draft_id) && isOptionalThreadId(value.message_thread_id)
}

export function parseUpdate(value: unknown): IUpdate | null {
  if (!isRecord(value) || !isId(value.update_id)) return null
  const keys = ['message', 'callback_query', 'widget_query', 'stopped_message_generation'] as const
  if (keys.filter((key) => value[key] !== undefined).length > 1) return null
  if (value.message !== undefined) return isMessage(value.message) ? { update_id: value.update_id, message: value.message } : null
  if (value.callback_query !== undefined) return isCallback(value.callback_query) ? { update_id: value.update_id, callback_query: value.callback_query } : null
  if (value.widget_query !== undefined) return isWidget(value.widget_query) ? { update_id: value.update_id, widget_query: value.widget_query } : null
  if (value.stopped_message_generation !== undefined) return isStop(value.stopped_message_generation) ? { update_id: value.update_id, stopped_message_generation: value.stopped_message_generation } : null
  return { update_id: value.update_id }
}
