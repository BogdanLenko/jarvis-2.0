import type { IUpdate } from '@/telegram/auth/update-types'

export function updateKey(update: IUpdate): string {
  if (!update.message) return `update:${update.update_id}`
  const message = update.message
  return `${message.chat.id}:${message.message_thread_id ?? 'general'}`
}
