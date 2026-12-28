import type { INewThread, IThread, IThreadStore } from '@/threads/thread-types'

export class MemoryThreadStore implements IThreadStore {
  private readonly threads: IThread[] = []

  async getByAddress(botId: number, chatId: number, threadId: number | null): Promise<IThread | null> {
    return this.threads.find((thread) => thread.botId === botId && thread.chatId === chatId && thread.messageThreadId === threadId) || null
  }

  async getSystem(botId: number, chatId: number, kind: 'inbox' | 'daemon'): Promise<IThread | null> {
    return this.threads.find((thread) => thread.botId === botId && thread.chatId === chatId && thread.kind === kind) || null
  }

  async insert(thread: INewThread): Promise<IThread> {
    if (await this.getByAddress(thread.botId, thread.chatId, thread.messageThreadId)) throw new Error('Thread already exists')
    if ((thread.kind === 'inbox' || thread.kind === 'daemon') && await this.getSystem(thread.botId, thread.chatId, thread.kind)) throw new Error('System topic already exists')
    const saved = { ...thread, id: this.threads.length + 1 }
    this.threads.push(saved)
    return saved
  }

  async rename(id: number, title: string, shouldRename: boolean): Promise<void> {
    const thread = this.threads.find((candidate) => candidate.id === id)
    if (!thread) throw new Error('Thread was not found')
    thread.title = title
    thread.shouldRename = shouldRename
  }

  async setSessionId(id: number, sessionId: string | null): Promise<void> {
    const thread = this.threads.find((candidate) => candidate.id === id)
    if (!thread) throw new Error('Thread was not found')
    thread.opencodeSessionId = sessionId
  }
}
