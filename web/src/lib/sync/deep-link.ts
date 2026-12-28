export type TDeepLinkTab = 'lab' | 'board' | 'study' | 'dashboard'

export interface IDeepLinkCommand {
  action: 'open-file' | 'open-board' | 'open-deck' | 'switch-tab'
  tab?: TDeepLinkTab
  project?: string
  path?: string
  boardId?: string
  deck?: string
  isLogic?: boolean
  sourceKind?: 'scene' | 'plot'
}

export interface IRouteSnapshot {
  activeTab: string
  activeProject: string | null
  activeFile?: { project?: string; path: string; kind: string; sourceKind?: string } | null
  activeBoardId: string | null
  activeStudyDeck: string | null
}

export const ROUTE_STORAGE_KEY = 'ws-route-state'
const VALID_TABS = new Set<string>(['lab', 'board', 'study', 'dashboard'])

function isSafeRel(value: string): boolean {
  return Boolean(value) && !value.includes('..') && !value.includes('\\') && !value.startsWith('/')
}

export function parseDeepLinkFromLocation(search: string, tgStartParam?: string): IDeepLinkCommand | null {
  const params = new URLSearchParams(search)
  const project = params.get('project')?.trim() ?? ''
  const file = params.get('file')?.trim() ?? ''
  if (file && !isSafeRel(file)) return null
  if (project && !isSafeRel(project)) return null
  if (project && file) {
    const isLogic = params.get('logic') === '1'
    const sourceRaw = params.get('source')
    const sourceKind: 'scene' | 'plot' = sourceRaw === 'plot' || file.endsWith('.plot') ? 'plot' : 'scene'
    return { action: 'open-file', project, path: file, ...(isLogic ? { isLogic: true, sourceKind } : {}) }
  }
  const tab = params.get('tab')?.trim() ?? ''
  const boardId = params.get('board')?.trim() ?? ''
  if (tab === 'board' || boardId) {
    return { action: 'open-board', ...(boardId ? { boardId } : {}) }
  }
  const deck = params.get('deck')?.trim() ?? ''
  if (deck) {
    return { action: 'open-deck', deck }
  }
  if (VALID_TABS.has(tab)) {
    return { action: 'switch-tab', tab: tab as TDeepLinkTab }
  }
  if (project && isSafeRel(project)) {
    return { action: 'switch-tab', tab: 'lab', project }
  }
  if (tgStartParam && tgStartParam.startsWith('tab_')) {
    const candidate = tgStartParam.slice(4)
    if (VALID_TABS.has(candidate)) {
      return { action: 'switch-tab', tab: candidate as TDeepLinkTab }
    }
  }
  return null
}

export function buildRouteSearch(state: IRouteSnapshot): string {
  const params = new URLSearchParams()
  if (state.activeTab === 'board') {
    params.set('tab', 'board')
    if (state.activeBoardId) params.set('board', state.activeBoardId)
  } else if (state.activeTab === 'study') {
    params.set('tab', 'study')
    if (state.activeStudyDeck) params.set('deck', state.activeStudyDeck)
  } else if (state.activeTab === 'dashboard') {
    params.set('tab', 'dashboard')
  } else if (state.activeFile?.project && state.activeFile.path) {
    params.set('project', state.activeFile.project)
    params.set('file', state.activeFile.path)
    if (state.activeFile.kind === 'logic') {
      params.set('logic', '1')
      if (state.activeFile.sourceKind) params.set('source', state.activeFile.sourceKind)
    }
  } else if (state.activeProject) {
    params.set('project', state.activeProject)
  }
  const query = params.toString()
  return query ? `?${query}` : ''
}
