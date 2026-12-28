import type { IStoppedGeneration } from '@/telegram/auth/update-types'
import type { IDraftRegistration } from '@/telegram/streaming/streaming-types'

interface IRegisteredDraft {
  chatId: number
  threadId: number | null
  controller: AbortController
  onInterrupt?: () => void
}

const MAX_DRAFT_ID = 2_147_483_647

export class DraftRegistry {
  private nextId = 0
  private readonly active = new Map<number, IRegisteredDraft>()

  register(chatId: number, threadId: number | null, onInterrupt?: () => void): IDraftRegistration {
    const draftId = this.allocateId()
    const controller = new AbortController()
    this.active.set(draftId, { chatId, threadId, controller, onInterrupt })
    return {
      draftId,
      signal: controller.signal,
      unregister: () => {
        this.active.delete(draftId)
      },
    }
  }

  owns(stop: IStoppedGeneration): boolean {
    const entry = this.active.get(stop.draft_id)
    if (!entry) return false
    return entry.chatId === stop.chat.id && entry.threadId === (stop.message_thread_id ?? null)
  }

  stop(stop: IStoppedGeneration): boolean {
    if (!this.owns(stop)) return false
    const entry = this.active.get(stop.draft_id)
    if (!entry) return false
    this.active.delete(stop.draft_id)
    entry.controller.abort()
    entry.onInterrupt?.()
    return true
  }

  private allocateId(): number {
    do {
      this.nextId = this.nextId >= MAX_DRAFT_ID ? 1 : this.nextId + 1
    } while (this.active.has(this.nextId))
    return this.nextId
  }
}
