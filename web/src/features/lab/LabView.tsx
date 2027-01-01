import { useCallback, useEffect, useRef, useState, type FC } from 'react'
import { PanelLeftOpen, PanelRightOpen } from 'lucide-react'
import { LabMobileBar, LabTabBar, type TMobileLabPane } from '@/features/lab/bars'
import { LabInspector } from '@/features/lab/inspector'
import { LabDocumentPane } from '@/features/lab/LabDocumentPane'
import { LabSceneTabPane } from '@/features/lab/LabSceneTabPane'
import { exportCanvasMp4, exportCanvasPng, type IVideoExportOptions } from '@/features/lab/scene'
import { ProjectSidebar } from '@/features/lab/sidebar'
import { runProjectAction, runProjectFileAction } from '@/features/lab/sidebar/menu'
import { apiClient, cn } from '@/lib'
import { useWorkspaceStore, type IHubFileNode, type IHubProject, type ILabTab } from '@/store'

export interface ILabViewProps { isVisible?: boolean }

export const LabView: FC<ILabViewProps> = ({ isVisible = true }) => {
  const [projects, setProjects] = useState<IHubProject[]>([])
  const [tree, setTree] = useState<IHubFileNode[]>([])
  const [isLoadingTree, setIsLoadingTree] = useState(false); const [isExporting, setIsExporting] = useState(false)
  const [mobilePane, setMobilePane] = useState<TMobileLabPane>('canvas')
  const canvasRefs = useRef(new Map<string, React.RefObject<HTMLCanvasElement | null>>())
  const registerSceneCanvas = useCallback((tabId: string, ref: React.RefObject<HTMLCanvasElement | null> | null) => { if (ref) canvasRefs.current.set(tabId, ref); else canvasRefs.current.delete(tabId) }, [])
  const activeProject = useWorkspaceStore((state) => state.activeProject)
  const openTabs = useWorkspaceStore((state) => state.openTabs)
  const activeLabTabId = useWorkspaceStore((state) => state.activeLabTabId)
  const setActiveProject = useWorkspaceStore((state) => state.setActiveProject)
  const openLabTab = useWorkspaceStore((state) => state.openLabTab)
  const closeLabTab = useWorkspaceStore((state) => state.closeLabTab)
  const setActiveLabTabId = useWorkspaceStore((state) => state.setActiveLabTabId)
  const isLeftOpen = useWorkspaceStore((state) => state.isLeftSidebarOpen)
  const isRightOpen = useWorkspaceStore((state) => state.isRightSidebarOpen)
  const toggleLeft = useWorkspaceStore((state) => state.toggleLeftSidebar)
  const toggleRight = useWorkspaceStore((state) => state.toggleRightSidebar)
  const pushToast = useWorkspaceStore((state) => state.pushToast)
  const projectsRev = useWorkspaceStore((state) => state.syncRev.projects)
  const filesRev = useWorkspaceStore((state) => state.syncRev.files)
  const activeTab = openTabs.find((item) => item.id === activeLabTabId) ?? null

  const loadProjects = useCallback(async () => {
    try {
      const data = await apiClient.get<{ projects: IHubProject[] }>('/api/projects')
      setProjects(data.projects)
      if (!activeProject && data.projects[0]) setActiveProject(data.projects[0].slug)
    } catch (err: unknown) { pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Ошибка загрузки проектов' }) }
  }, [activeProject, setActiveProject, pushToast])

  const loadTree = useCallback(async (slug: string, autoOpenFirst = false) => {
    setIsLoadingTree(true)
    try {
      const data = await apiClient.get<{ tree: IHubFileNode[] }>(`/api/files/tree?project=${encodeURIComponent(slug)}`)
      setTree(data.tree)
      if (autoOpenFirst && useWorkspaceStore.getState().openTabs.length === 0) {
        const preferred = data.tree.find((node) => node.kind === 'scene') ?? data.tree.find((node) => node.kind !== 'folder')
        if (preferred) openLabTab({ id: `${slug}:${preferred.path}`, title: preferred.name, kind: preferred.kind, ext: preferred.ext, scope: preferred.scope, project: slug, path: preferred.path })
      }
    } catch (err: unknown) { pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Ошибка чтения файлов' }) }
    finally { setIsLoadingTree(false) }
  }, [openLabTab, pushToast])

  useEffect(() => { void loadProjects() }, [loadProjects, projectsRev])
  useEffect(() => { if (activeProject) void loadTree(activeProject, filesRev === 0) }, [activeProject, loadTree, filesRev])

  const handleOpenNode = (node: IHubFileNode): void => {
    if (node.kind === 'folder') return
    openLabTab({ id: `${node.project ?? 'global'}:${node.path}`, title: node.name, kind: node.kind, ext: node.ext, scope: node.scope, project: node.project, path: node.path }); setMobilePane('canvas')
  }
  const handleSendTelegram = async (scope: 'project' | 'global', path: string, project?: string): Promise<void> => {
    try { await apiClient.post('/api/files/send-telegram', { scope, project, path }); pushToast({ tone: 'success', message: 'Отправлено в Telegram' }) }
    catch (err: unknown) { pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Бот не подключён' }) }
  }
  const handleExport = async (kind: 'png' | 'mp4', options?: IVideoExportOptions): Promise<void> => {
    const canvas = activeTab ? (canvasRefs.current.get(activeTab.id)?.current ?? null) : null
    if (!canvas || !activeProject) return
    setIsExporting(true)
    try {
      const base = activeTab?.title.replace(/\.scene$/, '') || 'scene'
      const result = kind === 'png' ? await exportCanvasPng(canvas, activeProject, base) : await exportCanvasMp4(canvas, activeProject, base, options)
      await loadTree(activeProject); pushToast({ tone: 'success', message: `Сохранено: ${result.path}`, actionLabel: 'В Telegram', onAction: () => { void handleSendTelegram('project', result.path, activeProject) } })
    } catch (err: unknown) { pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Ошибка экспорта' }) }
    finally { setIsExporting(false) }
  }
  const execFileAction = async (action: 'move' | 'copy' | 'rename' | 'delete', payload: { fromPath: string; toFolder?: string; newName?: string; scope?: 'project' | 'global' }): Promise<void> => {
    if (!activeProject) return
    try {
      const msg = await runProjectFileAction(action, activeProject, payload)
      if (action !== 'copy') closeLabTab(`${activeProject}:${payload.fromPath}`)
      await loadTree(activeProject); pushToast({ tone: action === 'delete' ? 'info' : 'success', message: msg })
    } catch (err: unknown) { pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Ошибка операции' }) }
  }
  const execProjectAction = async (action: 'rename' | 'delete', slug: string, newName?: string): Promise<void> => {
    try {
      const msg = await runProjectAction(action, slug, newName)
      if (action === 'delete') {
        for (const item of useWorkspaceStore.getState().openTabs) if (item.project === slug) closeLabTab(item.id)
        if (activeProject === slug) { const next = projects.find((p) => p.slug !== slug)?.slug ?? null; setActiveProject(next); if (!next) setTree([]) }
      }
      await loadProjects(); pushToast({ tone: action === 'delete' ? 'info' : 'success', message: msg })
    } catch (err: unknown) { pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Ошибка операции' }) }
  }
  const openSceneTabs = openTabs.filter((item) => item.kind === 'scene')

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1 gap-2 overflow-hidden px-2 pb-1 lg:gap-3 lg:px-4 lg:pb-4">
        <div className={cn('sidebar-drawer min-h-0 shrink-0 overflow-hidden', mobilePane === 'files' ? 'flex w-full flex-1 lg:flex-none' : 'hidden lg:flex', isLeftOpen ? 'lg:w-64 lg:opacity-100 lg:translate-x-0' : 'lg:pointer-events-none lg:-ml-3 lg:w-0 lg:-translate-x-2 lg:opacity-0')}>
          <ProjectSidebar
            className="h-full w-full lg:w-64"
            projects={projects} activeProject={activeProject} tree={tree} activePath={activeTab?.path ?? null} isLoading={isLoadingTree}
            onSelectProject={(slug) => setActiveProject(slug)}
            onCreateProject={async (name) => { const res = await apiClient.post<{ project: IHubProject }>('/api/projects', { name }); await loadProjects(); setActiveProject(res.project.slug) }}
            onRenameProject={(slug, newName) => execProjectAction('rename', slug, newName)}
            onDeleteProject={(slug) => execProjectAction('delete', slug)}
            onOpenNode={handleOpenNode}
            onCreateFolder={async (folderName) => { if (!activeProject) return; await apiClient.post('/api/files/mkdir', { project: activeProject, path: folderName }); await loadTree(activeProject) }}
            onUploadFile={async (file) => { if (!activeProject) return; const form = new FormData(); form.append('project', activeProject); form.append('file', file); await apiClient.post('/api/files/upload', form); await loadTree(activeProject); pushToast({ tone: 'success', message: `Загружено: ${file.name}` }) }}
            onCollapse={toggleLeft}
            onMoveNode={(fromPath, toFolder) => execFileAction('move', { fromPath, toFolder })}
            onCopyNode={(fromPath, toFolder) => execFileAction('copy', { fromPath, toFolder })}
            onRenameNode={(fromPath, newName) => execFileAction('rename', { fromPath, newName })}
            onSendTelegramNode={(node) => handleSendTelegram(node.scope, node.path, node.project)}
            onDeleteNode={(node) => execFileAction('delete', { fromPath: node.path, scope: node.scope })}
          />
        </div>
        <section className={cn('relative min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-surface shadow-soft', mobilePane === 'canvas' ? 'flex' : 'hidden lg:flex')}>
          <div className="flex shrink-0 items-center bg-surface">
            {!isLeftOpen && <button type="button" onClick={toggleLeft} aria-label="Показать панель файлов" className="hidden h-12 w-10 shrink-0 items-center justify-center text-ink-muted hover:text-ink lg:flex"><PanelLeftOpen size={16} aria-hidden="true" /></button>}
            <div className="min-w-0 flex-1"><LabTabBar tabs={openTabs} activeId={activeLabTabId} onSelect={setActiveLabTabId} onClose={closeLabTab} /></div>
            {!isRightOpen && <button type="button" onClick={toggleRight} aria-label="Показать инспектор" className="hidden h-12 w-10 shrink-0 items-center justify-center text-ink-muted hover:text-ink lg:flex"><PanelRightOpen size={16} aria-hidden="true" /></button>}
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            {openSceneTabs.map((sceneTab) => (
              <div key={sceneTab.id} className={activeLabTabId === sceneTab.id ? 'h-full w-full' : 'hidden'}>
                <LabSceneTabPane tab={sceneTab} isActive={isVisible && activeLabTabId === sceneTab.id} onRegisterCanvas={registerSceneCanvas} onExportPng={() => void handleExport('png')} isExporting={isExporting} />
              </div>
            ))}
            {activeTab?.kind !== 'scene' && (
              <LabDocumentPane tab={activeTab} onSendTelegram={(tab: ILabTab) => void handleSendTelegram(tab.scope, tab.path, tab.project)} />
            )}
          </div>
        </section>
        <div className={cn('sidebar-drawer min-h-0 shrink-0 overflow-hidden', mobilePane === 'inspector' ? 'flex w-full flex-1 lg:flex-none' : 'hidden lg:flex', isRightOpen ? 'lg:w-72 lg:opacity-100 lg:translate-x-0' : 'lg:pointer-events-none lg:-mr-3 lg:w-0 lg:translate-x-2 lg:opacity-0')}>
          <LabInspector className="h-full w-full lg:w-72" activeTab={activeTab} onExportMp4={(options) => handleExport('mp4', options)} isExporting={isExporting} onCollapse={toggleRight} />
        </div>
      </div>
      <LabMobileBar activePane={mobilePane} onSelect={setMobilePane} />
    </div>
  )
}
