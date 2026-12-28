import type { ITopicApi, TEnsureWorkspace } from '@/threads/topic-api'
import type { IThread, IThreadStore, TThreadKind } from '@/threads/thread-types'

const TOPIC_TITLE_LIMIT = 128
const MIN_TITLE_LENGTH = 3

export class ThreadRouter {
  private readonly pending = new Map<string, Promise<IThread>>()

  constructor(
    private readonly store: IThreadStore,
    private readonly api: ITopicApi,
    private readonly workspace: TEnsureWorkspace,
    private readonly botId: number,
    private readonly chatId: number,
    private readonly inboxName: string,
    private readonly daemonName: string,
  ) {}

  async resolve(threadId: number | null): Promise<IThread> {
    return this.once(`thread:${threadId}`, async () => {
      const existing = await this.store.getByAddress(this.botId, this.chatId, threadId)
      if (existing) return existing
      return this.insert(threadId, threadId === null ? 'general' : 'dynamic', threadId === null ? 'General' : 'Новая тема', false)
    })
  }

  async registerCreated(threadId: number, title: string, isImplicit: boolean): Promise<IThread> {
    return this.once(`thread:${threadId}`, async () => {
      const existing = await this.store.getByAddress(this.botId, this.chatId, threadId)
      if (existing) return existing
      return this.insert(threadId, 'dynamic', title, isImplicit)
    })
  }

  async ensureSystemTopics(): Promise<{ inbox: IThread; daemon: IThread }> {
    const inbox = await this.ensureSystem('inbox', this.inboxName)
    const daemon = await this.ensureSystem('daemon', this.daemonName)
    return { inbox, daemon }
  }

  async renameFromText(threadId: number, text: string): Promise<void> {
    const thread = await this.resolve(threadId)
    const title = Array.from(text.trim().replace(/\s+/g, ' ')).slice(0, TOPIC_TITLE_LIMIT).join('')
    if (thread.kind !== 'dynamic' || !thread.shouldRename || title.length < MIN_TITLE_LENGTH || title.startsWith('/')) return
    await this.api.editTopic(this.chatId, threadId, title)
    await this.store.rename(thread.id, title, false)
  }

  private async ensureSystem(kind: 'inbox' | 'daemon', name: string): Promise<IThread> {
    return this.once(`system:${kind}`, async () => {
      const existing = await this.store.getSystem(this.botId, this.chatId, kind)
      if (existing) return existing
      const threadId = await this.api.createTopic(this.chatId, name)
      return this.insert(threadId, kind, name, false)
    })
  }

  private async once(key: string, action: () => Promise<IThread>): Promise<IThread> {
    const existing = this.pending.get(key)
    if (existing) return existing
    const pending = action()
    this.pending.set(key, pending)
    try {
      return await pending
    } finally {
      // Remove completed or failed entries so subsequent callers after a failure can retry.
      this.pending.delete(key)
    }
  }

  private async insert(threadId: number | null, kind: TThreadKind, title: string, shouldRename: boolean): Promise<IThread> {
    const workspacePath = await this.workspace(this.botId, this.chatId, threadId)
    return this.store.insert({
      botId: this.botId, chatId: this.chatId, messageThreadId: threadId,
      kind, title, profile: kind, workspacePath, opencodeSessionId: null, shouldRename,
    })
  }
}
