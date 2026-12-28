import type { IOpenCodeAttachment } from '@/opencode/client'
import type { ITelegramApi } from '@/telegram/api/types'
import type { IMessage } from '@/telegram/auth/update-types'
import type { IThread } from '@/threads/thread-types'

export type TMediaDownloadApi = Pick<ITelegramApi, 'getFile' | 'downloadFile'>

export interface ISavedIncomingFile {
  relativePath: string
  absolutePath: string
  fileName: string
  mimeType: string
  sizeBytes: number
  isOpenCodeAttachable: boolean
}

export interface IIngestedMediaBatch {
  promptText: string
  attachments: IOpenCodeAttachment[]
  savedFiles: ISavedIncomingFile[]
  warnings: string[]
}

export type TDispatchMediaPrompt = (
  thread: IThread,
  promptText: string,
  attachments: IOpenCodeAttachment[],
) => void

export interface IIncomingMediaHandler {
  hasMedia(message: IMessage): boolean
  handleMedia(thread: IThread, message: IMessage, dispatch: TDispatchMediaPrompt): Promise<void>
  dispose(): void
}
