import type { IChat, IStoppedGeneration, IUpdate, IUser } from '@/telegram/auth/update-types'

interface IAuthorizedUpdate {
  chatId: number
}

function isAllowedChat(chat: IChat | undefined, allowedUserId: number): boolean {
  return chat?.type === 'private' && chat.id === allowedUserId
}

function isAllowedUser(user: IUser | undefined, allowedUserId: number): boolean {
  return user?.id === allowedUserId && user.is_bot === false
}

export function authorizeUpdate(
  update: IUpdate,
  allowedUserId: number,
  ownsDraft: (stop: IStoppedGeneration) => boolean = () => false,
): IAuthorizedUpdate | null {
  if (update.message) {
    const { chat, from } = update.message
    return isAllowedChat(chat, allowedUserId) && isAllowedUser(from, allowedUserId) ? { chatId: chat.id } : null
  }
  if (update.callback_query) {
    const { from, message } = update.callback_query
    const chat = message?.chat
    return isAllowedChat(chat, allowedUserId) && isAllowedUser(from, allowedUserId) ? { chatId: allowedUserId } : null
  }
  if (update.widget_query) {
    const { from, chat, message_id: messageId } = update.widget_query
    return isAllowedChat(chat, allowedUserId) && isAllowedUser(from, allowedUserId) && messageId !== undefined
      ? { chatId: allowedUserId } : null
  }
  const stopped = update.stopped_message_generation
  return stopped && isAllowedChat(stopped.chat, allowedUserId) && ownsDraft(stopped) ? { chatId: stopped.chat.id } : null
}
