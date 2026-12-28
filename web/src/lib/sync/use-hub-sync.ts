import { useEffect, useRef } from 'react'
import { apiClient, buildEventsUrl } from '@/lib/api-client'
import { buildRouteSearch, parseDeepLinkFromLocation, ROUTE_STORAGE_KEY } from '@/lib/sync/deep-link'
import type { IHubSyncEventPayload, IHubUiCommandPayload, IHubUiContextPayload } from '@/lib/sync/hub-sync-types'
import { useWorkspaceStore, type ILabTab, type TSyncTopic, type TWorkspaceTab } from '@/store'

const CONTEXT_DEBOUNCE_MS = 300
const SYNC_TOPICS = new Set<string>(['projects', 'files', 'board', 'study', 'tasks', 'prefs'])

interface ISavedRouteState {
  activeTab: TWorkspaceTab; activeProject: string | null; openTabs: ILabTab[]
  activeLabTabId: string | null; activeBoardId: string | null; activeStudyDeck: string | null
}

function handleUiCommand(command: IHubUiCommandPayload): void {
  const store = useWorkspaceStore.getState()
  if (command.action === 'open-file' && command.project && command.path) {
    const fileName = command.path.split('/').pop() ?? command.path
    if (command.isLogic) {
      const sourceKind = command.sourceKind ?? (command.path.endsWith('.plot') ? 'plot' : 'scene')
      store.openLabTab({
        id: `logic:${command.project}:${command.path}`, title: fileName,
        kind: 'logic', ext: 'logic', scope: 'project', project: command.project, path: command.path, sourceKind,
      })
    } else {
      const kind = command.path.endsWith('.scene') ? 'scene' : command.path.endsWith('.plot') ? 'plot' : command.path.endsWith('.circuit') ? 'circuit' : 'file'
      const ext = fileName.includes('.') ? (fileName.split('.').pop() ?? '').toLowerCase() : ''
      store.openLabTab({ id: `${command.project}:${command.path}`, title: fileName, kind, ext, scope: 'project', project: command.project, path: command.path })
    }
  } else if (command.action === 'open-board') {
    if (command.boardId) store.setActiveBoardId(command.boardId)
    store.setActiveTab('board')
    store.bumpSyncRev('board')
  } else if (command.action === 'open-deck' && command.deck) {
    store.openStudyDeck(command.deck)
    store.bumpSyncRev('study')
  } else if (command.action === 'switch-tab' && command.tab) {
    if (command.project) store.setActiveProject(command.project)
    store.setActiveTab(command.tab)
  }
  if (command.message) store.pushToast({ tone: command.tone ?? 'info', message: command.message })
}

function readSavedRoute(): ISavedRouteState | null {
  try {
    const raw = window.localStorage.getItem(ROUTE_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<ISavedRouteState> | null
    if (!parsed || typeof parsed !== 'object' || typeof parsed.activeTab !== 'string') return null
    return {
      activeTab: (['lab', 'board', 'study', 'dashboard'].includes(parsed.activeTab) ? parsed.activeTab : 'lab') as TWorkspaceTab,
      activeProject: typeof parsed.activeProject === 'string' ? parsed.activeProject : null,
      openTabs: Array.isArray(parsed.openTabs) ? parsed.openTabs.filter((item): item is ILabTab => Boolean(item && typeof item.id === 'string' && typeof item.path === 'string')) : [],
      activeLabTabId: typeof parsed.activeLabTabId === 'string' ? parsed.activeLabTabId : null,
      activeBoardId: typeof parsed.activeBoardId === 'string' ? parsed.activeBoardId : null,
      activeStudyDeck: typeof parsed.activeStudyDeck === 'string' ? parsed.activeStudyDeck : null,
    }
  } catch { return null }
}

export function useHubSync(): void {
  const didHydrateRef = useRef(false)
  const isPopStateRef = useRef(false)
  const activeTab = useWorkspaceStore((state) => state.activeTab)
  const activeProject = useWorkspaceStore((state) => state.activeProject)
  const activeLabTabId = useWorkspaceStore((state) => state.activeLabTabId)
  const openTabs = useWorkspaceStore((state) => state.openTabs)
  const activeBoardId = useWorkspaceStore((state) => state.activeBoardId)
  const activeStudyDeck = useWorkspaceStore((state) => state.activeStudyDeck)
  const sceneRuntimeError = useWorkspaceStore((state) => state.sceneRuntimeError)

  useEffect(() => {
    if (!didHydrateRef.current) {
      didHydrateRef.current = true
      const tgWindow = window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { start_param?: string } } } }
      const fromUrl = parseDeepLinkFromLocation(window.location.search, tgWindow.Telegram?.WebApp?.initDataUnsafe?.start_param)
      if (fromUrl) {
        handleUiCommand(fromUrl)
      } else {
        const saved = readSavedRoute()
        if (saved) useWorkspaceStore.getState().hydrateWorkspaceRoute(saved)
      }
    }
    const onPopState = (): void => {
      const cmd = parseDeepLinkFromLocation(window.location.search)
      if (!cmd) return
      isPopStateRef.current = true
      handleUiCommand(cmd)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    if (!didHydrateRef.current) return
    const activeLabTab = openTabs.find((item) => item.id === activeLabTabId) ?? null
    const snapshot: ISavedRouteState = { activeTab, activeProject, openTabs, activeLabTabId, activeBoardId, activeStudyDeck }
    try { window.localStorage.setItem(ROUTE_STORAGE_KEY, JSON.stringify(snapshot)) } catch { /* ignore storage errors */ }
    const nextSearch = buildRouteSearch({ activeTab, activeProject, activeFile: activeLabTab, activeBoardId, activeStudyDeck })
    if (nextSearch !== window.location.search && !isPopStateRef.current) {
      window.history.pushState(null, '', `${window.location.pathname}${nextSearch}${window.location.hash}`)
    }
    isPopStateRef.current = false
  }, [activeTab, activeProject, activeLabTabId, openTabs, activeBoardId, activeStudyDeck])

  useEffect(() => {
    const source = new EventSource(buildEventsUrl())
    const setLive = useWorkspaceStore.getState().setLiveConnected
    const onReady = (): void => { setLive(true) }
    const onHubEvent = (raw: MessageEvent<string>): void => {
      try {
        const event = JSON.parse(raw.data) as IHubSyncEventPayload
        if (event.topic === 'ui-command' && event.command) handleUiCommand(event.command)
        else if (SYNC_TOPICS.has(event.topic)) useWorkspaceStore.getState().bumpSyncRev(event.topic as TSyncTopic)
      } catch { /* ignore malformed event */ }
    }
    source.addEventListener('open', onReady); source.addEventListener('ready', onReady)
    source.addEventListener('hub', onHubEvent as EventListener); source.addEventListener('error', () => { setLive(false) })
    return () => { setLive(false); source.close() }
  }, [])

  useEffect(() => {
    const activeLabTab = openTabs.find((item) => item.id === activeLabTabId) ?? null
    const payload: IHubUiContextPayload = {
      activeTab, activeProject: activeLabTab?.project ?? activeProject,
      activeFilePath: activeLabTab?.path ?? null, activeFileKind: activeLabTab?.kind ?? null,
      activeBoardId, activeStudyDeck, runtimeError: sceneRuntimeError,
    }
    const timer = window.setTimeout(() => { void apiClient.post('/api/hub/context', payload).catch(() => {}) }, CONTEXT_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [activeTab, activeProject, activeLabTabId, openTabs, activeBoardId, activeStudyDeck, sceneRuntimeError])
}
