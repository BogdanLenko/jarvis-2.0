import type { IVerificationReport } from '@/hub/workspace/verify/verify-types'
import type { IOpenCodeProviderService } from '@/opencode/providers'
import type { ITaskStore, TTaskStatus } from '@/storage/tasks'
import type { ITelegramApi } from '@/telegram/api/types'

export interface IHubConfig {
  enabled: boolean; host: string; port: number; workspacesDir: string; webDistDir: string
  botToken?: string; allowedUserId?: number; chatId?: number; publicUrl?: string
  adminUser?: string; adminPassword?: string; sessionSecret?: string; sessionTtlSec?: number; cookieSecure?: boolean
  devLocalOnly: boolean; timezone: string; databasePath?: string; skillsDir: string
}

export interface IHubDependencies {
  config: IHubConfig
  telegramApi?: Pick<ITelegramApi, 'sendPhoto' | 'sendDocument'>
  taskStore?: ITaskStore
  defaultThreadId?: () => Promise<number>
  onRunAgent?: (prompt: string) => Promise<void>
  providerService?: IOpenCodeProviderService
  logger?: { info(message: string): void; error(message: string): void }
}

export type THubNodeKind = 'file' | 'folder' | 'scene' | 'plot' | 'circuit'
export type TFileScope = 'project' | 'global'

export interface IHubProject {
  slug: string
  name: string
  description: string
  accent: string
  updatedAt: string
  fileCount: number
}

export interface IHubFileNode {
  name: string
  path: string
  kind: THubNodeKind
  ext: string
  size: number
  updatedAt: string
  scope: TFileScope
  project?: string
  children?: IHubFileNode[]
}

export interface ISceneParamSpec {
  id: string; label: string; min: number; max: number; step: number; value: number
  unit?: string; accent?: string; resetsTrajectory?: boolean
}

export interface ISceneToggleSpec {
  id: string
  label: string
  value: boolean
}

export interface ISceneMetricSpec { id: string; label?: string; unit?: string; precision?: number }

export interface ISceneManifest {
  id: string
  title: string
  description: string
  engine: 'blackburn' | 'custom' | 'hybrid2d'
  view2d?: { xRange: [number, number]; yRange: [number, number] }
  params: ISceneParamSpec[]
  toggles: ISceneToggleSpec[]
  metrics?: ISceneMetricSpec[]
  camera: { position: [number, number, number]; target: [number, number, number] }
  durationSec: number
}

export interface IModelLogicStep {
  id: number; title: string; description: string; formula: string; codeRef?: string; live?: string
}
export interface IModelLogicCheck {
  label: string; expected: string; actual: string; passed: boolean
}
export interface IModelLogicDoc {
  title: string; summary: string; assumptions: string[]; steps: IModelLogicStep[]; checks: IModelLogicCheck[]
}

export interface ISceneBundle {
  manifest: ISceneManifest; physicsCode: string; sceneCode: string
  state: Record<string, number | boolean | string>; logic?: IModelLogicDoc
  passport?: unknown; compiledJs?: string; sha256?: string; verification?: IVerificationReport
}
export type TBoardNodeType = 'note' | 'formula' | 'file' | 'project'

export interface IBoardNode {
  id: string
  type: TBoardNodeType
  title: string
  content: string
  x: number
  y: number
  accent?: string
  refPath?: string
  projectSlug?: string
}

export interface IBoardEdge { id: string; from: string; to: string }
export interface IBoardData { nodes: IBoardNode[]; edges: IBoardEdge[]; updatedAt: string }
export interface IBoardMeta { id: string; name: string; updatedAt: string; nodeCount: number }
export interface IBoardDocument extends IBoardData { id: string; name: string }
export interface IStudyDeck { id: string; name: string; description: string; accent: string; createdAt: string }

export interface IHubTask {
  id: number
  title: string
  status: TTaskStatus
  mode: 'reminder' | 'agent'
  rrule: string | null
  nextRunAt: string | null
  timezone: string
  column: 'planned' | 'active' | 'done'
  createdAt: string
  updatedAt: string
}

export interface IStudyCard {
  id: string; deck: string; front: string; back: string; formula?: string
  intervalDays: number; ease: number; dueAt: string; reps: number
}
export interface IStudyQuizQuestion {
  id: string; prompt: string; formula?: string; options: string[]; correctIndex: number; explanation: string
}
export interface IStudyQuiz {
  id: string; deck: string; title: string; questions: IStudyQuizQuestion[]
}
export interface IStudyQuizResult {
  id: string; quizId: string; deck: string; score: number; total: number; completedAt: string; wrongQuestionIds: string[]
}
export interface IStudyMatchRecord {
  deck: string; bestMs: number; updatedAt: string
}
export interface IStudyData {
  decks?: IStudyDeck[]; cards: IStudyCard[]; quizzes?: IStudyQuiz[]
  quizResults?: IStudyQuizResult[]; matchRecords?: IStudyMatchRecord[]; updatedAt: string
}
export interface IHubPreferences {
  theme: 'graphite' | 'slate' | 'light' | 'dark'; language?: 'en' | 'de' | 'ru'; exportFps: number; exportDurationSec: number
  defaultProject: string; memoryNotes: string
}
