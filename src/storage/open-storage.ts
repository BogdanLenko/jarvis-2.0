import { Database } from 'bun:sqlite'
import { SqliteApprovalStore } from '@/storage/approvals'
import { SqliteTaskStore } from '@/storage/tasks'
import { SqliteThreadStore } from '@/storage/SqliteThreadStore'
import type { ISqlDriver } from '@/storage/thread-row'

function assertValidDatabasePath(path: string): void {
  const trimmed = path.trim()
  if (!trimmed || trimmed === ':memory:' || /^file:/i.test(trimmed)) {
    throw new Error(`Invalid database path: ${path}`)
  }
}

export interface IOpenedStorage {
  database: Database
  threads: SqliteThreadStore
  tasks: SqliteTaskStore
  approvals: SqliteApprovalStore
}

export function openStorage(path: string): IOpenedStorage {
  assertValidDatabasePath(path)
  let database: Database
  try {
    database = new Database(path, { readwrite: true, create: false, strict: true })
  } catch {
    throw new Error(`Database unavailable: apply migrations/001_initial.sql to ${path} before starting`)
  }
  try {
    const row = database.query('PRAGMA user_version').get() as { user_version: number } | null
    if (row?.user_version !== 1) throw new Error('Unsupported schema version')
    database.query('PRAGMA foreign_keys = ON').run()
    database.query('PRAGMA busy_timeout = 5000').run()
    // Bun's generic statement return type is narrowed at this private SQL boundary.
    const driver = database as unknown as ISqlDriver
    return {
      database,
      threads: new SqliteThreadStore(driver),
      tasks: new SqliteTaskStore(driver),
      approvals: new SqliteApprovalStore(driver),
    }
  } catch (error) {
    database.close()
    throw error
  }
}
