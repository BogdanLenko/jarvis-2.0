import { useEffect, useRef } from 'react'
import { apiClient, buildEventsUrl } from '@/lib/api-client'
import { parseDeepLinkFromLocation } from '@/lib/sync/deep-link'
import type { IHubSyncEventPayload, IHubUiCommandPayload, IHubUiContextPayload } from '@/lib/sync/hub-sync-types'
import { useWorkspaceStore, type TSyncTopic } from '@/store'

const CONTEXT_DEBOUNCE_MS = 300
const SYNC_TOPICS = new Set<string>(['projects', 'files', 'board', 'study', 'tasks', 'prefs'])

function handleUiCommand(command: IHubUiCommandPayload): void {
  const store = useWorkspaceStore.getState()
  if (command.action === 'open-file' && command.project && command.path) {
    const fileName = command.path.split('/').pop() ?? command.path
    const kind = command.path.endsWith('.scene') ? 'scene' : command.path.endsWith('.plot') ? 'plot' : command.path.endsWith('.circuit') ? 'circuit' : 'file'
    const ext = fileName.includes('.') ? (fileName.split('.').pop() ?? '').toLowerCase() : ''
    store.openLabTab({
      id: `${command.project}:${command.path}`,
      title: fileName,
      kind,
      ext,
      scope: 'project',
      project: command.project,
      path: command.path,
    })
  } else if (command.action === 'open-board') {
    if (command.boardId) store.setActiveBoardId(command.boardId)
    store.setActiveTab('board')
    store.bumpSyncRev('board')
  } else if (command.action === 'open-deck' && command.deck) {
    store.openStudyDeck(command.deck)
    store.bumpSyncRev('study')
  } else if (command.action === 'switch-tab' && command.tab) {
    store.setActiveTab(command.tab)
  }
  if (command.message) {
    store.pushToast({ tone: command.tone ?? 'info', message: command.message })
  }
}

export function useHubSync(): void {
  const didApplyDeepLinkRef = useRef(false)
  useEffect(() => {
    if (didApplyDeepLinkRef.current) return
    didApplyDeepLinkRef.current = true
    const tgWindow = window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { start_param?: string } } } }
    const command = parseDeepLinkFromLocation(window.location.search, tgWindow.Telegram?.WebApp?.initDataUnsafe?.start_param)
    if (!command) return
    handleUiCommand(command)
    if (window.location.search) {
      window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`)
    }
  }, [])
  const activeTab = useWorkspaceStore((state) => state.activeTab)
  const activeProject = useWorkspaceStore((state) => state.activeProject)
  const activeLabTabId = useWorkspaceStore((state) => state.activeLabTabId)
  const openTabs = useWorkspaceStore((state) => state.openTabs)
  const activeBoardId = useWorkspaceStore((state) => state.activeBoardId)
  const activeStudyDeck = useWorkspaceStore((state) => state.activeStudyDeck)

  useEffect(() => {
    const source = new EventSource(buildEventsUrl())
    const setLive = useWorkspaceStore.getState().setLiveConnected

    const onReady = (): void => { setLive(true) }
    const onHubEvent = (raw: MessageEvent<string>): void => {
      try {
        const event = JSON.parse(raw.data) as IHubSyncEventPayload
        if (event.topic === 'ui-command' && event.command) {
          handleUiCommand(event.command)
        } else if (SYNC_TOPICS.has(event.topic)) {
          useWorkspaceStore.getState().bumpSyncRev(event.topic as TSyncTopic)
        }
      } catch { /* ignore malformed event */ }
    }

    source.addEventListener('open', onReady)
    source.addEventListener('ready', onReady)
    source.addEventListener('hub', onHubEvent as EventListener)
    source.addEventListener('error', () => { setLive(false) })

    return () => {
      setLive(false)
      source.close()
    }
  }, [])

  useEffect(() => {
    const activeLabTab = openTabs.find((item) => item.id === activeLabTabId) ?? null
    const payload: IHubUiContextPayload = {
      activeTab,
      activeProject: activeLabTab?.project ?? activeProject,
      activeFilePath: activeLabTab?.path ?? null,
      activeFileKind: activeLabTab?.kind ?? null,
      activeBoardId,
      activeStudyDeck,
    }
    const timer = window.setTimeout(() => {
      void apiClient.post('/api/hub/context', payload).catch(() => {})
    }, CONTEXT_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [activeTab, activeProject, activeLabTabId, openTabs, activeBoardId, activeStudyDeck])
}
