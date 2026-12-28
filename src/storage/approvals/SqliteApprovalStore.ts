import type { IApprovalStore, ICreateApprovalInput, IPendingApproval, TApprovalStatus } from '@/storage/approvals/approval-types'
import type { ISqlDriver } from '@/storage/thread-row'

interface IApprovalRow {
  id: number
  thread_id: number
  opencode_session_id: string
  permission_request_id: string
  action: string
  resource: string
  status: TApprovalStatus
  expires_at: string
  decided_by: number | null
  created_at: string
  decided_at: string | null
}

const SELECT_COLUMNS = `id, thread_id, opencode_session_id, permission_request_id, action, resource, status, expires_at, decided_by, created_at, decided_at`

function toApproval(row: IApprovalRow): IPendingApproval {
  return {
    id: row.id,
    threadId: row.thread_id,
    opencodeSessionId: row.opencode_session_id,
    permissionRequestId: row.permission_request_id,
    action: row.action,
    resource: row.resource,
    status: row.status,
    expiresAt: row.expires_at,
    decidedBy: row.decided_by,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
  }
}

export class SqliteApprovalStore implements IApprovalStore {
  constructor(private readonly driver: ISqlDriver) {}

  create(input: ICreateApprovalInput): IPendingApproval {
    const result = this.driver.query(
      `INSERT INTO pending_approvals (thread_id, opencode_session_id, permission_request_id, action, resource, status, expires_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
    ).run(
      input.threadId,
      input.opencodeSessionId,
      input.permissionRequestId,
      input.action,
      input.resource,
      input.expiresAt,
    )
    const created = this.getById(Number(result.lastInsertRowid))
    if (!created) throw new Error('Failed to load created approval row')
    return created
  }

  getById(id: number): IPendingApproval | null {
    const row = this.driver.query(`SELECT ${SELECT_COLUMNS} FROM pending_approvals WHERE id = ?`).get(id) as IApprovalRow | null
    return row ? toApproval(row) : null
  }

  decide(id: number, status: 'approved' | 'rejected' | 'expired', decidedBy?: number): boolean {
    const result = this.driver.query(
      `UPDATE pending_approvals
       SET status = ?, decided_by = ?, decided_at = CURRENT_TIMESTAMP
       WHERE id = ? AND status = 'pending'`,
    ).run(status, decidedBy ?? null, id)
    return result.changes > 0
  }

  listExpiredPending(nowIso: string): IPendingApproval[] {
    const stmt = this.driver.query(
      `SELECT ${SELECT_COLUMNS} FROM pending_approvals WHERE status = 'pending' AND expires_at <= ? ORDER BY id ASC`,
    )
    const rows = (stmt.all ? stmt.all(nowIso) : []) as IApprovalRow[]
    return rows.map(toApproval)
  }
}
