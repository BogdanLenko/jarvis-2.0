import type { ICreateTaskInput, ITask, ITaskStore, TTaskStatus } from '@/storage/tasks/task-types'
import type { ISqlDriver } from '@/storage/thread-row'

interface ITaskRow {
  id: number
  thread_id: number
  title: string
  status: TTaskStatus
  due_at_utc: string | null
  timezone: string
  recurrence_rule: string | null
  next_run_at: string | null
  created_at: string
  updated_at: string
}

const SELECT_COLUMNS = `id, thread_id, title, status, due_at_utc, timezone, recurrence_rule, next_run_at, created_at, updated_at`

function toTask(row: ITaskRow): ITask {
  return {
    id: row.id,
    threadId: row.thread_id,
    title: row.title,
    status: row.status,
    dueAtUtc: row.due_at_utc,
    timezone: row.timezone,
    recurrenceRule: row.recurrence_rule,
    nextRunAt: row.next_run_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export class SqliteTaskStore implements ITaskStore {
  constructor(private readonly driver: ISqlDriver) {}

  create(input: ICreateTaskInput): ITask {
    const result = this.driver.query(
      `INSERT INTO tasks (thread_id, title, status, due_at_utc, timezone, recurrence_rule, next_run_at)
       VALUES (?, ?, 'open', ?, ?, ?, ?)`,
    ).run(
      input.threadId,
      input.title,
      input.dueAtUtc,
      input.timezone,
      input.recurrenceRule,
      input.nextRunAt,
    )
    const created = this.getById(Number(result.lastInsertRowid))
    if (!created) throw new Error('Failed to load created task row')
    return created
  }

  getById(id: number): ITask | null {
    const row = this.driver.query(`SELECT ${SELECT_COLUMNS} FROM tasks WHERE id = ?`).get(id) as ITaskRow | null
    return row ? toTask(row) : null
  }

  listOpen(): ITask[] {
    const stmt = this.driver.query(
      `SELECT ${SELECT_COLUMNS} FROM tasks WHERE status = 'open' ORDER BY next_run_at IS NULL, next_run_at ASC, id ASC`,
    )
    const rows = (stmt.all ? stmt.all() : []) as ITaskRow[]
    return rows.map(toTask)
  }

  listAll(): ITask[] {
    const stmt = this.driver.query(
      `SELECT ${SELECT_COLUMNS} FROM tasks ORDER BY status = 'open' DESC, next_run_at IS NULL, next_run_at ASC, id DESC`,
    )
    const rows = (stmt.all ? stmt.all() : []) as ITaskRow[]
    return rows.map(toTask)
  }

  listDue(nowIso: string): ITask[] {
    const stmt = this.driver.query(
      `SELECT ${SELECT_COLUMNS} FROM tasks WHERE status = 'open' AND next_run_at IS NOT NULL AND next_run_at <= ? ORDER BY next_run_at ASC, id ASC`,
    )
    const rows = (stmt.all ? stmt.all(nowIso) : []) as ITaskRow[]
    return rows.map(toTask)
  }

  updateSchedule(id: number, nextRunAt: string | null, dueAtUtc?: string | null): boolean {
    const result = dueAtUtc !== undefined
      ? this.driver.query(`UPDATE tasks SET next_run_at = ?, due_at_utc = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(nextRunAt, dueAtUtc, id)
      : this.driver.query(`UPDATE tasks SET next_run_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(nextRunAt, id)
    return result.changes > 0
  }

  setStatus(id: number, status: TTaskStatus): boolean {
    const result = this.driver.query(
      `UPDATE tasks SET status = ?, next_run_at = CASE WHEN ? = 'open' THEN next_run_at ELSE NULL END, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    ).run(status, status, id)
    return result.changes > 0
  }

  recordDelivery(eventKey: string, taskId: number, threadId: number, status: string, messageId?: number): boolean {
    const result = this.driver.query(
      `INSERT OR IGNORE INTO deliveries (event_key, task_id, thread_id, status, telegram_message_id)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(eventKey, taskId, threadId, status, messageId ?? null)
    return result.changes > 0
  }
}
