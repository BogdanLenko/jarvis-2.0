export type TThreadKind = 'general' | 'inbox' | 'daemon' | 'dynamic'

export interface IThread {
  id: number
  botId: number
  chatId: number
  messageThreadId: number | null
  kind: TThreadKind
  title: string
  profile: string
  workspacePath: string
  opencodeSessionId: string | null
  shouldRename: boolean
}

export interface INewThread extends Omit<IThread, 'id'> {}

export interface IThreadStore {
  getByAddress(botId: number, chatId: number, threadId: number | null): Promise<IThread | null>
  getSystem(botId: number, chatId: number, kind: 'inbox' | 'daemon'): Promise<IThread | null>
  insert(thread: INewThread): Promise<IThread>
  rename(id: number, title: string, shouldRename: boolean): Promise<void>
  setSessionId(id: number, sessionId: string | null): Promise<void>
}
