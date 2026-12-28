import type { TSyncTopic, TWorkspaceTab } from '@/store/workspace-types'

export type THubUiCommandAction = 'open-file' | 'open-board' | 'open-deck' | 'switch-tab' | 'toast'

export interface IHubUiCommandPayload {
  action: THubUiCommandAction
  tab?: TWorkspaceTab
  project?: string
  path?: string
  boardId?: string
  deck?: string
  isLogic?: boolean
  sourceKind?: 'scene' | 'plot'
  message?: string
  tone?: 'info' | 'success' | 'error'
}

export interface IHubSyncEventPayload {
  topic: TSyncTopic | 'ui-command'
  project?: string
  path?: string
  command?: IHubUiCommandPayload
  ts: number
}

export interface IHubUiContextPayload {
  activeTab: TWorkspaceTab
  activeProject: string | null
  activeFilePath: string | null
  activeFileKind: string | null
  activeBoardId: string | null
  activeStudyDeck: string | null
  runtimeError?: string | null
}
