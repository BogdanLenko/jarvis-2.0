import type { IRenderedPanel, TSettingsApi } from '@/telegram/settings/settings-types'

export async function sendPanel(
  api: TSettingsApi,
  chatId: number,
  threadId: number | null,
  panel: IRenderedPanel,
): Promise<void> {
  const target = threadId === null ? { chat_id: chatId } : { chat_id: chatId, message_thread_id: threadId }
  try {
    await api.sendRichMessage({
      ...target,
      rich_message: { markdown: panel.text },
      reply_markup: panel.markup,
    })
  } catch {
    await api.sendMessage({ ...target, text: panel.text, reply_markup: panel.markup })
  }
}

export async function editPanel(
  api: TSettingsApi,
  chatId: number,
  messageId: number,
  panel: IRenderedPanel,
): Promise<void> {
  try {
    await api.editMessageText({
      chat_id: chatId,
      message_id: messageId,
      rich_message: { markdown: panel.text },
      reply_markup: panel.markup,
    })
  } catch {
    await api.editMessageText({
      chat_id: chatId,
      message_id: messageId,
      text: panel.text,
      reply_markup: panel.markup,
    })
  }
}

export async function deleteMessageSafe(api: TSettingsApi, chatId: number, messageId: number): Promise<boolean> {
  try {
    await api.deleteMessage({ chat_id: chatId, message_id: messageId })
    return true
  } catch {
    return false
  }
}

export async function answerCallbackSafe(
  api: TSettingsApi,
  callbackQueryId: string,
  text?: string,
  showAlert = false,
): Promise<void> {
  try {
    await api.answerCallbackQuery({
      callback_query_id: callbackQueryId,
      ...(text ? { text } : {}),
      ...(showAlert ? { show_alert: true } : {}),
    })
  } catch {
    // Ignore expired callback query IDs cleanly
  }
}
