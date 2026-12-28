import type { ITelegramErrorDetails, ITelegramResponseParameters, TTelegramErrorKind } from './error-types'

export class TelegramApiError extends Error {
  readonly kind: TTelegramErrorKind
  readonly method: string
  readonly status?: number
  readonly errorCode?: number
  readonly retryAfter?: number
  readonly parameters?: ITelegramResponseParameters

  constructor(details: ITelegramErrorDetails) {
    super(details.message)
    this.name = 'TelegramApiError'
    this.kind = details.kind
    this.method = details.method
    this.status = details.status
    this.errorCode = details.errorCode
    this.parameters = details.parameters
    this.retryAfter = details.parameters?.retry_after
  }
}
