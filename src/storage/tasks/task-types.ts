export type TTaskStatus = 'open' | 'done' | 'cancelled'

export interface ITask {
  id: number
  threadId: number
  title: string
  status: TTaskStatus
  dueAtUtc: string | null
  timezone: string
  recurrenceRule: string | null
  nextRunAt: string | null
  createdAt: string
  updatedAt: string
}

export interface ICreateTaskInput {
  threadId: number
  title: string
  timezone: string
  dueAtUtc: string | null
  recurrenceRule: string | null
  nextRunAt: string | null
}

export interface ITaskStore {
  create(input: ICreateTaskInput): ITask
  getById(id: number): ITask | null
  listOpen(): ITask[]
  listAll(): ITask[]
  listDue(nowIso: string): ITask[]
  updateSchedule(id: number, nextRunAt: string | null, dueAtUtc?: string | null): boolean
  setStatus(id: number, status: TTaskStatus): boolean
  recordDelivery(eventKey: string, taskId: number, threadId: number, status: string, messageId?: number): boolean
}
