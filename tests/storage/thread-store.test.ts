import { describe, expect, test } from 'bun:test'
import { MemoryThreadStore } from '@/storage/MemoryThreadStore'
import { SqliteThreadStore } from '@/storage/SqliteThreadStore'
import type { INewThread } from '@/threads/thread-types'

const thread: INewThread = {
  botId: 1,
  chatId: 2,
  messageThreadId: 3,
  kind: 'dynamic',
  title: 'New topic',
  profile: 'default',
  workspacePath: '/tmp/3',
  opencodeSessionId: null,
  shouldRename: true,
}

describe('SQLite repository contract', () => {
  test('uses bound parameters and returns inserted thread', async () => {
    const calls: unknown[][] = []
    const row = { id: 1, bot_id: 1, chat_id: 2, message_thread_id: 3, kind: 'dynamic', title: 'New topic', profile: 'default', workspace_path: '/tmp/3', opencode_session_id: null, should_rename: 1 }
    const driver = {
      query: (sql: string) => ({
        get: (...parameters: unknown[]) => { calls.push([sql, ...parameters]); return row },
        run: (...parameters: unknown[]) => { calls.push([sql, ...parameters]); return { changes: 1, lastInsertRowid: 1 } },
      }),
    }
    const store = new SqliteThreadStore(driver)
    const saved = await store.insert(thread)
    expect(saved).toEqual({ id: 1, ...thread })
    expect(calls[0]?.[0]).toContain('VALUES')
    expect(calls[0]?.slice(1)).toEqual([1, 2, 3, 'dynamic', 'New topic', 'default', '/tmp/3', null, 1])
  })

  test('uses null-safe comparison for General and updates the right id', async () => {
    const calls: unknown[][] = []
    const driver = {
      query: (sql: string) => ({
        get: (...parameters: unknown[]) => { calls.push([sql, ...parameters]); return null },
        run: (...parameters: unknown[]) => { calls.push([sql, ...parameters]); return { changes: 1, lastInsertRowid: 0 } },
      }),
    }
    const store = new SqliteThreadStore(driver)
    expect(await store.getByAddress(1, 2, null)).toBeNull()
    await store.rename(5, 'Title', false)
    expect(calls[0]?.[0]).toContain('message_thread_id IS ?')
    expect(calls[0]?.slice(1)).toEqual([1, 2, null])
    expect(calls[1]?.slice(1)).toEqual(['Title', 0, 5])
  })

  test('updates opencode_session_id with bound parameters and fails if missing', async () => {
    const calls: unknown[][] = []
    let changes = 1
    const driver = {
      query: (sql: string) => ({
        get: (...parameters: unknown[]) => { calls.push([sql, ...parameters]); return null },
        run: (...parameters: unknown[]) => { calls.push([sql, ...parameters]); return { changes, lastInsertRowid: 0 } },
      }),
    }
    const store = new SqliteThreadStore(driver)
    await store.setSessionId(5, 'sess-123')
    expect(calls[0]?.[0]).toContain('opencode_session_id = ?')
    expect(calls[0]?.slice(1)).toEqual(['sess-123', 5])

    changes = 0
    await expect(store.setSessionId(99, null)).rejects.toThrow('Thread was not found')
  })

  test('MemoryThreadStore updates opencodeSessionId', async () => {
    const store = new MemoryThreadStore()
    const saved = await store.insert(thread)
    await store.setSessionId(saved.id, 'sess-abc')
    expect((await store.getByAddress(1, 2, 3))?.opencodeSessionId).toBe('sess-abc')
    await expect(store.setSessionId(999, 'x')).rejects.toThrow('Thread was not found')
  })
})
