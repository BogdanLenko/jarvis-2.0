export interface ITelegramResponseParameters {
  retry_after?: number
  migrate_to_chat_id?: number
}

export type TTelegramErrorKind = 'api' | 'http' | 'network' | 'parse' | 'abort'

export interface ITelegramErrorDetails {
  kind: TTelegramErrorKind
  method: string
  message: string
  status?: number
  errorCode?: number
  parameters?: ITelegramResponseParameters
}
