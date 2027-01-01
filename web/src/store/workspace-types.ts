export const WorkspaceTabEnum = {
  Lab: 'lab',
  Board: 'board',
  Study: 'study',
  Dashboard: 'dashboard',
} as const

export type TWorkspaceTab = (typeof WorkspaceTabEnum)[keyof typeof WorkspaceTabEnum]
export type TSyncTopic = 'projects' | 'files' | 'board' | 'study' | 'tasks' | 'prefs'
export type TAuthMode = 'session' | 'telegram' | 'dev-local' | null
export type TThemeMode = 'graphite' | 'slate' | 'light'
export type TLanguageCode = 'en' | 'de' | 'ru'
export type TPrefsSection = 'general' | 'assistant' | 'memory' | 'system'
export type THubNodeKind = 'file' | 'folder' | 'scene' | 'plot' | 'circuit'
export type TLabTabKind = THubNodeKind | 'logic'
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

export interface IBoardMetaItem { id: string; name: string; updatedAt: string; nodeCount: number }

export interface ILabTab {
  id: string
  title: string
  kind: TLabTabKind
  ext: string
  scope: TFileScope
  project?: string
  path: string
  sourceKind?: 'scene' | 'plot'
}

export interface IToastItem {
  id: string
  message: string
  tone: 'info' | 'success' | 'error'
  actionLabel?: string
  onAction?: () => void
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

export interface ISceneMetricSpec {
  id: string
  label?: string
  unit?: string
  precision?: number
}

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

export const SCENE_ELEMENT_ITEMS = [
  { id: 'grid', label: 'Сетка' },
  { id: 'frame', label: 'Рама и стойки' },
  { id: 'strings', label: 'Нити подвеса' },
  { id: 'knot', label: 'Узел подвеса' },
  { id: 'bob', label: 'Шарик (груз)' },
  { id: 'shadow', label: 'Тень на полу' },
  { id: 'trail', label: 'Траектория' },
  { id: 'vectors', label: 'Векторы (v, a)' },
] as const

export type TSceneElementId = (typeof SCENE_ELEMENT_ITEMS)[number]['id']

export const DEFAULT_SCENE_ELEMENTS: Record<TSceneElementId, boolean> = {
  grid: true, frame: true, strings: true, knot: true, bob: true, shadow: true, trail: true, vectors: true,
}

export interface ISceneTelemetry {
  t: number
  metrics: Record<string, number>
}

export interface ISceneTimelineState {
  minT: number
  maxT: number
  currentT: number
  isLive: boolean
  isScrubbing: boolean
  scrubTargetT: number | null
  jumpLiveTick: number
}
