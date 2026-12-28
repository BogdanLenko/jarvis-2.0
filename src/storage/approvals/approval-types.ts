export type TApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired'

export interface IPendingApproval {
  id: number
  threadId: number
  opencodeSessionId: string
  permissionRequestId: string
  action: string
  resource: string
  status: TApprovalStatus
  expiresAt: string
  decidedBy: number | null
  createdAt: string
  decidedAt: string | null
}

export interface ICreateApprovalInput {
  threadId: number
  opencodeSessionId: string
  permissionRequestId: string
  action: string
  resource: string
  expiresAt: string
}

export interface IApprovalStore {
  create(input: ICreateApprovalInput): IPendingApproval
  getById(id: number): IPendingApproval | null
  decide(id: number, status: 'approved' | 'rejected' | 'expired', decidedBy?: number): boolean
  listExpiredPending(nowIso: string): IPendingApproval[]
}
