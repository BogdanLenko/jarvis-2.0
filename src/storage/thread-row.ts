import type { IThread, TThreadKind } from '@/threads/thread-types'

export type TSqlValue = string | number | null

export interface ISqlStatement {
  get(...parameters: TSqlValue[]): unknown
  all?(...parameters: TSqlValue[]): unknown[]
  run(...parameters: TSqlValue[]): { changes: number; lastInsertRowid: number | bigint }
}

export interface ISqlDriver {
  query(sql: string): ISqlStatement
}

export interface IThreadRow {
  id: number
  bot_id: number
  chat_id: number
  message_thread_id: number | null
  kind: TThreadKind
  title: string
  profile: string
  workspace_path: string
  opencode_session_id: string | null
  should_rename: number
}

export function toThread(row: IThreadRow): IThread {
  return {
    id: row.id,
    botId: row.bot_id,
    chatId: row.chat_id,
    messageThreadId: row.message_thread_id,
    kind: row.kind,
    title: row.title,
    profile: row.profile,
    workspacePath: row.workspace_path,
    opencodeSessionId: row.opencode_session_id,
    shouldRename: row.should_rename === 1,
  }
}
