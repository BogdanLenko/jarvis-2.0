import type {
  IAnswerWidgetQueryParams, IEditMessageWidgetDataParams, IGetFileParams, IInputRichMessageMedia,
  ISendDocumentParams, ISendPhotoParams, ISendWidgetParams, ITelegramFile, IUploadFile,
} from '@/telegram/api/media'

export interface ITelegramUser {
  id: number
  is_bot: boolean
  first_name: string
  has_topics_enabled?: boolean
  allows_users_to_create_topics?: boolean
}
export interface ITelegramChat {
  id: number
  type: 'private' | 'group' | 'supergroup' | 'channel'
}
export interface ITelegramMessage {
  message_id: number
  date: number
  chat: ITelegramChat
  from?: ITelegramUser
  message_thread_id?: number
  text?: string
}
export interface ITelegramCallbackQuery {
  id: string
  from: ITelegramUser
  chat_instance: string
  message?: ITelegramMessage
  data?: string
  inline_message_id?: string
  game_short_name?: string
}
export interface ITelegramUpdate {
  update_id: number
  message?: ITelegramMessage
  edited_message?: ITelegramMessage
  channel_post?: ITelegramMessage
  edited_channel_post?: ITelegramMessage
  callback_query?: ITelegramCallbackQuery
}
export interface ICreateForumTopicParams {
  chat_id: number | string
  name: string
}
export interface IEditForumTopicParams extends ICreateForumTopicParams {
  message_thread_id: number
}
export interface ITelegramForumTopic {
  message_thread_id: number
  name: string
  icon_color: number
  icon_custom_emoji_id?: string
}
export interface ITelegramInlineKeyboardButton {
  text: string
  callback_data?: string
  url?: string
  web_app?: { url: string }
}
export interface ITelegramInlineKeyboardMarkup {
  inline_keyboard: ITelegramInlineKeyboardButton[][]
}
export type TTelegramRichMessage =
  | { markdown: string; html?: never; media?: IInputRichMessageMedia[] }
  | { html: string; markdown?: never; media?: IInputRichMessageMedia[] }
export interface ISendRichMessageParams {
  chat_id: number | string
  message_thread_id?: number
  rich_message: TTelegramRichMessage
  reply_markup?: ITelegramInlineKeyboardMarkup
  attachments?: IUploadFile[]
}
export interface ISendRichMessageDraftParams {
  chat_id: number | string
  message_thread_id?: number
  draft_id: number
  rich_message: TTelegramRichMessage
  can_stop?: boolean
  keep_on_stop?: boolean
}
export interface IEditMessageTextParams {
  chat_id: number | string
  message_id: number
  text?: string
  rich_message?: TTelegramRichMessage
  reply_markup?: ITelegramInlineKeyboardMarkup
}
export interface ISendMessageParams {
  chat_id: number | string
  message_thread_id?: number
  text: string
  reply_markup?: ITelegramInlineKeyboardMarkup
}
export interface IAnswerCallbackQueryParams {
  callback_query_id: string
  text?: string
  show_alert?: boolean
}
export interface IDeleteMessageParams {
  chat_id: number | string
  message_id: number
}
export interface IGetUpdatesParams {
  offset?: number
  timeout?: number
  allowed_updates?: string[]
}
export interface ITelegramBotCommand {
  command: string
  description: string
}
export interface ISetMyCommandsParams {
  commands: ITelegramBotCommand[]
}
export type TTelegramFetch = (url: string, init: RequestInit) => Promise<Response>
export interface ITelegramApiOptions {
  token: string
  baseUrl?: string
  fetch?: TTelegramFetch
}
export interface ITelegramApi {
  getMe(): Promise<ITelegramUser>
  getUpdates(params: IGetUpdatesParams, signal?: AbortSignal): Promise<ITelegramUpdate[]>
  createForumTopic(params: ICreateForumTopicParams): Promise<ITelegramForumTopic>
  editForumTopic(params: IEditForumTopicParams): Promise<true>
  sendRichMessage(params: ISendRichMessageParams): Promise<ITelegramMessage>
  sendRichMessageDraft(params: ISendRichMessageDraftParams): Promise<true>
  editMessageText(params: IEditMessageTextParams): Promise<ITelegramMessage | true>
  sendMessage(params: ISendMessageParams): Promise<ITelegramMessage>
  sendPhoto(params: ISendPhotoParams): Promise<ITelegramMessage>
  sendDocument(params: ISendDocumentParams): Promise<ITelegramMessage>
  sendWidget(params: ISendWidgetParams): Promise<ITelegramMessage>
  answerWidgetQuery(params: IAnswerWidgetQueryParams): Promise<true>
  editMessageWidgetData(params: IEditMessageWidgetDataParams): Promise<true>
  getFile(params: IGetFileParams): Promise<ITelegramFile>
  downloadFile(filePath: string, signal?: AbortSignal): Promise<Uint8Array>
  answerCallbackQuery(params: IAnswerCallbackQueryParams): Promise<true>
  deleteMessage(params: IDeleteMessageParams): Promise<true>
  setMyCommands?(params: ISetMyCommandsParams): Promise<true>
}
