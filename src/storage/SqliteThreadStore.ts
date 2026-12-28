import { toThread } from '@/storage/thread-row'
import type { ISqlDriver, IThreadRow } from '@/storage/thread-row'
import type { INewThread, IThread, IThreadStore } from '@/threads/thread-types'

export class SqliteThreadStore implements IThreadStore {
  constructor(private readonly database: ISqlDriver) {}

  async getByAddress(botId: number, chatId: number, threadId: number | null): Promise<IThread | null> {
    const row = this.database.query(
      'SELECT * FROM threads WHERE bot_id = ? AND chat_id = ? AND message_thread_id IS ?',
    ).get(botId, chatId, threadId) as IThreadRow | null
    return row ? toThread(row) : null
  }

  async getSystem(botId: number, chatId: number, kind: 'inbox' | 'daemon'): Promise<IThread | null> {
    const row = this.database.query(
      'SELECT * FROM threads WHERE bot_id = ? AND chat_id = ? AND kind = ?',
    ).get(botId, chatId, kind) as IThreadRow | null
    return row ? toThread(row) : null
  }

  async insert(thread: INewThread): Promise<IThread> {
    const result = this.database.query(
      'INSERT INTO threads (bot_id, chat_id, message_thread_id, kind, title, profile, workspace_path, opencode_session_id, should_rename) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(thread.botId, thread.chatId, thread.messageThreadId, thread.kind, thread.title, thread.profile, thread.workspacePath, thread.opencodeSessionId, Number(thread.shouldRename))
    const row = this.database.query('SELECT * FROM threads WHERE id = ?').get(Number(result.lastInsertRowid)) as IThreadRow | null
    if (!row) throw new Error('Thread was not persisted')
    return toThread(row)
  }

  async rename(id: number, title: string, shouldRename: boolean): Promise<void> {
    const result = this.database.query(
      'UPDATE threads SET title = ?, should_rename = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    ).run(title, Number(shouldRename), id)
    if (result.changes !== 1) throw new Error('Thread was not found')
  }

  async setSessionId(id: number, sessionId: string | null): Promise<void> {
    const result = this.database.query(
      'UPDATE threads SET opencode_session_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    ).run(sessionId, id)
    if (result.changes !== 1) throw new Error('Thread was not found')
  }
}
