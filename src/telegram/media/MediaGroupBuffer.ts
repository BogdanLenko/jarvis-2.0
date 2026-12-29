import type { IVoiceConfig } from '@/config/config-types'
import type { IModelInputCapabilities } from '@/opencode/providers'
import type { IMessage } from '@/telegram/auth/update-types'
import { hasMessageMedia, ingestMediaMessages, type transcribeAudioFile } from '@/telegram/media/ingest'
import type { IIncomingMediaHandler, TDispatchMediaPrompt, TMediaDownloadApi } from '@/telegram/media/media-ingest-types'
import type { IThread } from '@/threads/thread-types'

const DEFAULT_ALBUM_DEBOUNCE_MS = 600

interface IAlbumBucket {
  timer: ReturnType<typeof setTimeout>
  messages: IMessage[]
  thread: IThread
  dispatch: TDispatchMediaPrompt
}

export interface IMediaGroupBufferOptions {
  api: TMediaDownloadApi
  debounceMs?: number
  voice?: IVoiceConfig
  resolveVoice?: () => Promise<IVoiceConfig>
  getCapabilities?: (thread: IThread) => Promise<IModelInputCapabilities>
  transcribe?: typeof transcribeAudioFile
  onError?: (error: unknown) => void
}

export class MediaGroupBuffer implements IIncomingMediaHandler {
  private readonly buckets = new Map<string, IAlbumBucket>()
  private readonly debounceMs: number

  constructor(private readonly options: IMediaGroupBufferOptions) {
    this.debounceMs = options.debounceMs ?? DEFAULT_ALBUM_DEBOUNCE_MS
  }

  hasMedia(message: IMessage): boolean {
    return hasMessageMedia(message)
  }

  async handleMedia(thread: IThread, message: IMessage, dispatch: TDispatchMediaPrompt): Promise<void> {
    const ingestOptions = {
      voice: this.options.voice,
      resolveVoice: this.options.resolveVoice,
      getCapabilities: this.options.getCapabilities,
      transcribe: this.options.transcribe,
    }
    if (!message.media_group_id) {
      const batch = await ingestMediaMessages(this.options.api, thread, [message], ingestOptions)
      dispatch(thread, batch.promptText, batch.attachments)
      return
    }
    const key = `${thread.chatId}:${thread.messageThreadId ?? 'general'}:${message.media_group_id}`
    const existing = this.buckets.get(key)
    const messages = existing ? [...existing.messages, message] : [message]
    if (existing) clearTimeout(existing.timer)

    const timer = setTimeout(() => {
      const bucket = this.buckets.get(key)
      if (!bucket) return
      this.buckets.delete(key)
      void ingestMediaMessages(this.options.api, bucket.thread, bucket.messages, ingestOptions)
        .then((batch) => { bucket.dispatch(bucket.thread, batch.promptText, batch.attachments) })
        .catch((error: unknown) => { this.options.onError?.(error) })
    }, this.debounceMs)

    this.buckets.set(key, { timer, messages, thread, dispatch })
  }

  dispose(): void {
    for (const bucket of this.buckets.values()) {
      clearTimeout(bucket.timer)
    }
    this.buckets.clear()
  }
}
