export type TDeepLinkTab = 'lab' | 'board' | 'study' | 'dashboard'

export interface IDeepLinkCommand {
  action: 'open-file' | 'open-board' | 'open-deck' | 'switch-tab'
  tab?: TDeepLinkTab
  project?: string
  path?: string
  boardId?: string
  deck?: string
}

const VALID_TABS = new Set<string>(['lab', 'board', 'study', 'dashboard'])

function isSafeRel(value: string): boolean {
  return Boolean(value) && !value.includes('..') && !value.includes('\\') && !value.startsWith('/')
}

export function parseDeepLinkFromLocation(search: string, tgStartParam?: string): IDeepLinkCommand | null {
  const params = new URLSearchParams(search)
  const project = params.get('project')?.trim() ?? ''
  const file = params.get('file')?.trim() ?? ''
  if (project && file && isSafeRel(project) && isSafeRel(file)) {
    return { action: 'open-file', project, path: file }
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
  if (tgStartParam && tgStartParam.startsWith('tab_')) {
    const candidate = tgStartParam.slice(4)
    if (VALID_TABS.has(candidate)) {
      return { action: 'switch-tab', tab: candidate as TDeepLinkTab }
    }
  }
  return null
}
