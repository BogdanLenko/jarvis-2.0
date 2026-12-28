export interface IUploadFile {
  fieldName?: string
  fileName: string
  data: Uint8Array
  mimeType: string
}

export interface IInputMediaItem {
  type: 'photo' | 'document' | 'video' | 'audio'
  media: string
  caption?: string
}

export interface IInputRichMessageMedia {
  id: string
  media: IInputMediaItem
}

export interface ITelegramFile {
  file_id: string
  file_unique_id: string
  file_size?: number
  file_path?: string
}

export interface IGetFileParams {
  file_id: string
}

export interface ISendPhotoParams {
  chat_id: number | string
  message_thread_id?: number
  photo: IUploadFile | string
  caption?: string
}

export interface ISendDocumentParams {
  chat_id: number | string
  message_thread_id?: number
  document: IUploadFile | string
  caption?: string
}

export interface ISendWidgetParams {
  chat_id: number | string
  message_thread_id?: number
  html: string
  width?: number
  height?: number
  public_data?: string
  chat_data?: string
  caption?: string
  allow_queries?: boolean
}

export interface IAnswerWidgetQueryParams {
  widget_query_id: string
  data?: string
}

export interface IEditMessageWidgetDataParams {
  chat_id?: number | string
  message_id?: number
  inline_message_id?: string
  chat_data?: string
  public_data?: string
}
