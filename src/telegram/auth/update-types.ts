export interface IUser {
  id: number
  is_bot: boolean
}

export interface IChat {
  id: number
  type: 'private' | 'group' | 'supergroup' | 'channel'
}

export interface IPhotoSize {
  file_id: string
  file_unique_id: string
  width: number
  height: number
  file_size?: number
}

export interface IFileAttachment {
  file_id: string
  file_unique_id: string
  file_name?: string
  mime_type?: string
  file_size?: number
}

export interface IMessage {
  message_id: number
  message_thread_id?: number
  chat: IChat
  from?: IUser
  text?: string
  caption?: string
  media_group_id?: string
  photo?: IPhotoSize[]
  document?: IFileAttachment
  audio?: IFileAttachment
  video?: IFileAttachment
  voice?: IFileAttachment
  animation?: IFileAttachment
  forum_topic_created?: { name: string; is_name_implicit?: boolean }
  forum_topic_edited?: { name?: string }
}

export interface ICallbackQuery {
  id: string
  from: IUser
  message?: IMessage
  data?: string
}

export interface IWidgetQuery {
  id: string
  from: IUser
  chat?: IChat
  message_id?: number
  data: string
}

export interface IStoppedGeneration {
  chat: IChat
  message_thread_id?: number
  draft_id: number
}

export interface IUpdate {
  update_id: number
  message?: IMessage
  callback_query?: ICallbackQuery
  widget_query?: IWidgetQuery
  stopped_message_generation?: IStoppedGeneration
}
