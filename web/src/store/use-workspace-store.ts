import { create } from 'zustand'
import type { IModelLogicDoc } from '@/features/lab/logic/model-logic-types'
import { applyDomTheme, normalizeTheme } from '@/lib/ui/theme'
import {
  DEFAULT_SCENE_ELEMENTS,
  type IBoardMetaItem, type ILabTab, type ISceneManifest, type ISceneTelemetry, type ISceneTimelineState, type IToastItem,
  type TLanguageCode, type TPrefsSection, type TSceneElementId, type TSyncTopic, type TAuthMode, type TThemeMode, type TWorkspaceTab,
} from '@/store/workspace-types'

interface IWorkspaceState {
  activeTab: TWorkspaceTab; theme: TThemeMode; language: TLanguageCode; lowPowerMode: boolean
  activeProject: string | null; openTabs: ILabTab[]; activeLabTabId: string | null
  isFilesOpen: boolean; isPrefsOpen: boolean; prefsInitialSection: TPrefsSection
  isLeftSidebarOpen: boolean; isRightSidebarOpen: boolean; toasts: IToastItem[]
  sceneManifest: ISceneManifest | null; sceneParams: Record<string, number>; sceneToggles: Record<string, boolean>
  sceneElements: Record<TSceneElementId, boolean>; keepFullTrail: boolean; trailSeconds: number
  clearTrailTick: number; sceneLogic: IModelLogicDoc | null; scenePlaying: boolean; sceneResetTick: number
  sceneTelemetry: ISceneTelemetry; sceneTimeline: ISceneTimelineState; plotParams: Record<string, number>; plotSpecTitle: string; plotParamSpecs: ISceneManifest['params']
  boards: IBoardMetaItem[]; activeBoardId: string | null; pendingStudyDeck: string | null
  activeStudyDeck: string | null; isLiveConnected: boolean; syncRev: Record<TSyncTopic, number>
  authMode: TAuthMode; sceneRuntimeError: string | null

  setActiveTab: (tab: TWorkspaceTab) => void; toggleTheme: () => void; setTheme: (theme: TThemeMode) => void
  setLanguage: (lang: TLanguageCode) => void; setLowPowerMode: (enabled: boolean) => void; setActiveProject: (slug: string | null) => void
  openLabTab: (tab: ILabTab) => void; closeLabTab: (id: string) => void; setActiveLabTabId: (id: string) => void
  setFilesOpen: (isOpen: boolean) => void; setPrefsOpen: (isOpen: boolean) => void; openPrefsAt: (section: TPrefsSection) => void
  toggleLeftSidebar: () => void; toggleRightSidebar: () => void
  pushToast: (toast: Omit<IToastItem, 'id'>) => void; dismissToast: (id: string) => void
  setSceneContext: (manifest: ISceneManifest | null, saved?: Record<string, number | boolean | string>) => void
  setSceneParam: (id: string, value: number) => void; setSceneToggle: (id: string, value: boolean) => void
  setSceneElement: (id: TSceneElementId, visible: boolean) => void
  setKeepFullTrail: (keep: boolean) => void; setTrailSeconds: (seconds: number) => void
  triggerClearTrail: () => void; setSceneLogic: (doc: IModelLogicDoc | null) => void
  setScenePlaying: (isPlaying: boolean) => void; triggerSceneReset: () => void
  setSceneTelemetry: (telemetry: ISceneTelemetry) => void
  setSceneTimeline: (patch: Partial<ISceneTimelineState>) => void; seekSceneTimeline: (targetT: number) => void; setSceneScrubbing: (isScrubbing: boolean) => void; jumpSceneLive: () => void
  setPlotContext: (title: string, params: ISceneManifest['params']) => void; setPlotParam: (id: string, value: number) => void
  setBoardsState: (boards: IBoardMetaItem[], activeBoardId: string | null) => void
  setActiveBoardId: (id: string | null) => void; openStudyDeck: (deckName: string | null) => void
  setActiveStudyDeck: (deckName: string | null) => void; setLiveConnected: (isLive: boolean) => void
  bumpSyncRev: (topic: TSyncTopic) => void; setAuthMode: (mode: TAuthMode) => void
  setSceneRuntimeError: (error: string | null) => void
  hydrateWorkspaceRoute: (saved: { activeTab: TWorkspaceTab; activeProject: string | null; openTabs: ILabTab[]; activeLabTabId: string | null; activeBoardId: string | null; activeStudyDeck: string | null }) => void
}

function readInitialLang(): TLanguageCode {
  if (typeof window === 'undefined') return 'en'
  const raw = window.localStorage.getItem('ws-lang')
  return raw === 'de' || raw === 'ru' ? raw : 'en'
}

const DEFAULT_TIMELINE: ISceneTimelineState = { minT: 0, maxT: 0, currentT: 0, isLive: true, isScrubbing: false, scrubTargetT: null, jumpLiveTick: 0 }

const savedTheme: TThemeMode = typeof window !== 'undefined' ? normalizeTheme(window.localStorage.getItem('ws-theme')) : 'light'
const savedLowPower: boolean = typeof window !== 'undefined' && window.localStorage.getItem('ws-low-power') === 'true'
if (typeof document !== 'undefined') { applyDomTheme(savedTheme); document.documentElement.dataset.lowPower = savedLowPower ? 'true' : 'false' }

export const useWorkspaceStore = create<IWorkspaceState>((set) => ({
  activeTab: 'lab', theme: savedTheme, language: readInitialLang(), lowPowerMode: savedLowPower,
  activeProject: null, openTabs: [], activeLabTabId: null,
  isFilesOpen: false, isPrefsOpen: false, prefsInitialSection: 'general',
  isLeftSidebarOpen: true, isRightSidebarOpen: true, toasts: [],
  sceneManifest: null, sceneParams: {}, sceneToggles: {},
  sceneElements: { ...DEFAULT_SCENE_ELEMENTS }, keepFullTrail: true, trailSeconds: 12,
  clearTrailTick: 0, sceneLogic: null, scenePlaying: true, sceneResetTick: 0,
  sceneTelemetry: { t: 0, metrics: {} }, sceneTimeline: { ...DEFAULT_TIMELINE },
  plotParams: {}, plotSpecTitle: '', plotParamSpecs: [],
  boards: [], activeBoardId: null, pendingStudyDeck: null,
  activeStudyDeck: null, isLiveConnected: false,
  syncRev: { projects: 0, files: 0, board: 0, study: 0, tasks: 0, prefs: 0 }, authMode: null, sceneRuntimeError: null,

  setActiveTab: (activeTab) => set({ activeTab }),
  toggleTheme: () => set((state) => {
    const next: TThemeMode = state.theme === 'light' ? 'graphite' : 'light'
    window.localStorage.setItem('ws-theme', next); applyDomTheme(next)
    return { theme: next }
  }),
  setTheme: (theme) => set(() => {
    window.localStorage.setItem('ws-theme', theme); applyDomTheme(theme)
    return { theme }
  }),
  setLanguage: (language) => set(() => { window.localStorage.setItem('ws-lang', language); document.documentElement.lang = language; return { language } }),
  setLowPowerMode: (lowPowerMode) => set(() => { window.localStorage.setItem('ws-low-power', lowPowerMode ? 'true' : 'false'); document.documentElement.dataset.lowPower = lowPowerMode ? 'true' : 'false'; return { lowPowerMode } }),
  setActiveProject: (activeProject) => set({ activeProject }),
  openLabTab: (tab) => set((state) => ({
    activeTab: 'lab', activeProject: tab.project ?? state.activeProject,
    openTabs: state.openTabs.some((item) => item.id === tab.id) ? state.openTabs : [...state.openTabs, tab],
    activeLabTabId: tab.id, isFilesOpen: false,
  })),
  closeLabTab: (id) => set((state) => {
    const next = state.openTabs.filter((item) => item.id !== id)
    return { openTabs: next, activeLabTabId: state.activeLabTabId === id ? (next[next.length - 1]?.id ?? null) : state.activeLabTabId }
  }),
  setActiveLabTabId: (activeLabTabId) => set({ activeLabTabId }),
  setFilesOpen: (isFilesOpen) => set({ isFilesOpen }),
  setPrefsOpen: (isPrefsOpen) => set((state) => ({ isPrefsOpen, prefsInitialSection: isPrefsOpen ? state.prefsInitialSection : 'general' })),
  openPrefsAt: (prefsInitialSection) => set({ isPrefsOpen: true, prefsInitialSection }),
  toggleLeftSidebar: () => set((state) => ({ isLeftSidebarOpen: !state.isLeftSidebarOpen })),
  toggleRightSidebar: () => set((state) => ({ isRightSidebarOpen: !state.isRightSidebarOpen })),
  pushToast: (toast) => set((state) => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    window.setTimeout(() => { useWorkspaceStore.getState().dismissToast(id) }, 4500)
    return { toasts: [...state.toasts.slice(-3), { ...toast, id }] }
  }),
  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) })),
  setSceneContext: (manifest, saved = {}) => set(() => {
    if (!manifest) return { sceneManifest: null, sceneParams: {}, sceneToggles: {}, sceneTelemetry: { t: 0, metrics: {} }, sceneTimeline: { ...DEFAULT_TIMELINE } }
    const sceneParams: Record<string, number> = {}
    for (const param of manifest.params) sceneParams[param.id] = typeof saved[param.id] === 'number' ? Number(saved[param.id]) : param.value
    const sceneToggles: Record<string, boolean> = {}
    for (const toggle of manifest.toggles) sceneToggles[toggle.id] = typeof saved[toggle.id] === 'boolean' ? Boolean(saved[toggle.id]) : toggle.value
    return { sceneManifest: manifest, sceneParams, sceneToggles, sceneTelemetry: { t: 0, metrics: {} }, sceneTimeline: { ...DEFAULT_TIMELINE } }
  }),
  setSceneParam: (id, value) => set((state) => ({ sceneParams: { ...state.sceneParams, [id]: value } })),
  setSceneToggle: (id, value) => set((state) => ({ sceneToggles: { ...state.sceneToggles, [id]: value } })),
  setSceneElement: (id, visible) => set((state) => ({ sceneElements: { ...state.sceneElements, [id]: visible } })),
  setKeepFullTrail: (keepFullTrail) => set({ keepFullTrail }),
  setTrailSeconds: (trailSeconds) => set({ trailSeconds }),
  triggerClearTrail: () => set((state) => ({ clearTrailTick: state.clearTrailTick + 1 })),
  setSceneLogic: (sceneLogic) => set({ sceneLogic }),
  setScenePlaying: (scenePlaying) => set({ scenePlaying }),
  triggerSceneReset: () => set((state) => ({ sceneResetTick: state.sceneResetTick + 1, sceneTimeline: { ...DEFAULT_TIMELINE, jumpLiveTick: state.sceneTimeline.jumpLiveTick + 1 } })),
  setSceneTelemetry: (sceneTelemetry) => set({ sceneTelemetry }),
  setSceneTimeline: (patch) => set((state) => ({ sceneTimeline: { ...state.sceneTimeline, ...patch } })),
  seekSceneTimeline: (targetT) => set((state) => ({ sceneTimeline: { ...state.sceneTimeline, currentT: targetT, scrubTargetT: targetT, isLive: false } })),
  setSceneScrubbing: (isScrubbing) => set((state) => ({ sceneTimeline: { ...state.sceneTimeline, isScrubbing } })),
  jumpSceneLive: () => set((state) => ({ sceneTimeline: { ...state.sceneTimeline, currentT: state.sceneTimeline.maxT, scrubTargetT: null, isScrubbing: false, isLive: true, jumpLiveTick: state.sceneTimeline.jumpLiveTick + 1 } })),
  setPlotContext: (plotSpecTitle, plotParamSpecs) => set(() => {
    const plotParams: Record<string, number> = {}
    for (const param of plotParamSpecs) plotParams[param.id] = param.value
    return { plotSpecTitle, plotParamSpecs, plotParams }
  }),
  setPlotParam: (id, value) => set((state) => ({ plotParams: { ...state.plotParams, [id]: value } })),
  setBoardsState: (boards, activeBoardId) => set({ boards, activeBoardId }),
  setActiveBoardId: (activeBoardId) => set({ activeBoardId }),
  openStudyDeck: (pendingStudyDeck) => set({ activeTab: 'study', pendingStudyDeck }),
  setActiveStudyDeck: (activeStudyDeck) => set({ activeStudyDeck }),
  setLiveConnected: (isLiveConnected) => set({ isLiveConnected }),
  bumpSyncRev: (topic) => set((state) => ({ syncRev: { ...state.syncRev, [topic]: state.syncRev[topic] + 1 } })),
  setAuthMode: (authMode) => set({ authMode }),
  setSceneRuntimeError: (sceneRuntimeError) => set({ sceneRuntimeError }),
  hydrateWorkspaceRoute: (saved) => set({
    activeTab: saved.activeTab, activeProject: saved.activeProject, openTabs: saved.openTabs,
    activeLabTabId: saved.activeLabTabId, activeBoardId: saved.activeBoardId, activeStudyDeck: saved.activeStudyDeck,
  }),
}))
