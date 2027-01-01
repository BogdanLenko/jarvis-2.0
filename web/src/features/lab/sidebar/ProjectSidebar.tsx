import { useEffect, useRef, useState, type FC } from 'react'
import { ArrowLeft, ClipboardPaste, FolderPlus, PanelLeftClose, Upload } from 'lucide-react'
import { TruncatedText } from '@/components/ui'
import { FileTreeItem } from '@/features/lab/sidebar/FileTreeItem'
import { canDropInto, DRAG_PATH_MIME, FileContextMenu, getParentFolder, type IContextMenuState, type IFileClipboard } from '@/features/lab/sidebar/menu'
import { ProjectList } from '@/features/lab/sidebar/ProjectList'
import { cn, useT } from '@/lib'
import type { IHubFileNode, IHubProject } from '@/store'

export interface IProjectSidebarProps {
  projects: IHubProject[]; activeProject: string | null; tree: IHubFileNode[]; activePath: string | null; isLoading: boolean
  onSelectProject: (slug: string) => void; onCreateProject: (name: string) => Promise<void>
  onRenameProject: (slug: string, newName: string) => Promise<void>; onDeleteProject: (slug: string) => Promise<void>
  onOpenNode: (node: IHubFileNode) => void; onCreateFolder: (folderName: string) => Promise<void>
  onUploadFile: (file: File) => Promise<void>; onCollapse: () => void
  onMoveNode: (fromPath: string, toFolder: string) => Promise<void>
  onCopyNode: (fromPath: string, toFolder: string) => Promise<void>
  onRenameNode: (fromPath: string, newName: string) => Promise<void>
  onSendTelegramNode: (node: IHubFileNode) => Promise<void>
  onDeleteNode: (node: IHubFileNode) => Promise<void>
  className?: string
}

export const ProjectSidebar: FC<IProjectSidebarProps> = (props) => {
  const { t } = useT()
  const { projects, activeProject, tree, activePath, isLoading, onSelectProject, onCreateProject, onRenameProject, onDeleteProject, onOpenNode, onCreateFolder, onUploadFile, onCollapse, onMoveNode, onCopyNode, onRenameNode, onSendTelegramNode, onDeleteNode, className } = props
  const [showProjects, setShowProjects] = useState(!activeProject)
  const [isAddingFolder, setIsAddingFolder] = useState(false)
  const [folderName, setFolderName] = useState('')
  const [menu, setMenu] = useState<IContextMenuState | null>(null)
  const [clipboard, setClipboard] = useState<IFileClipboard | null>(null)
  const [renamingPath, setRenamingPath] = useState<string | null>(null)
  const [isRootDragOver, setIsRootDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const newFolderRef = useRef<HTMLFormElement>(null)
  const currentProject = projects.find((project) => project.slug === activeProject)

  useEffect(() => {
    if (!isAddingFolder) return
    const onDown = (event: MouseEvent): void => {
      if (newFolderRef.current && !newFolderRef.current.contains(event.target as Node)) {
        setIsAddingFolder(false); setFolderName('')
      }
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') { setIsAddingFolder(false); setFolderName('') }
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [isAddingFolder])

  const handleCreateFolder = async (): Promise<void> => {
    const trimmed = folderName.trim()
    if (!trimmed) return
    await onCreateFolder(trimmed); setFolderName(''); setIsAddingFolder(false)
  }

  const handlePaste = async (targetFolder: string): Promise<void> => {
    if (!clipboard) return
    if (clipboard.mode === 'copy') await onCopyNode(clipboard.path, targetFolder)
    else { await onMoveNode(clipboard.path, targetFolder); setClipboard(null) }
  }

  return (
    <aside className={cn('flex w-64 shrink-0 flex-col overflow-hidden rounded-2xl bg-surface shadow-soft', className)}>
      {showProjects || !activeProject ? (
        <div className="smooth-scroll flex-1 overflow-y-auto">
          <ProjectList projects={projects} activeSlug={activeProject} onCollapse={onCollapse} onSelect={(slug) => { onSelectProject(slug); setShowProjects(false) }} onCreate={async (name) => { await onCreateProject(name); setShowProjects(false) }} onRename={onRenameProject} onDelete={onDeleteProject} />
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2 px-3 pt-3 pb-1">
            <div className="flex items-center justify-between gap-2">
              <button type="button" onClick={() => setShowProjects(true)} className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink">
                <ArrowLeft size={16} aria-hidden="true" /><span>{t('lab.allProjects')}</span>
              </button>
              <button type="button" onClick={onCollapse} aria-label="Свернуть панель файлов" className="hidden h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink lg:flex">
                <PanelLeftClose size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="flex min-w-0 items-center justify-between gap-1">
              <TruncatedText className="min-w-0 flex-1 text-sm font-semibold text-ink">{currentProject?.name ?? activeProject}</TruncatedText>
              <div className="flex items-center gap-1 shrink-0">
                {clipboard && (
                  <button type="button" onClick={() => void handlePaste('')} aria-label="Вставить в корень" className="flex h-8 w-8 items-center justify-center rounded-lg text-slate hover:bg-slate-soft">
                    <ClipboardPaste size={16} aria-hidden="true" />
                  </button>
                )}
                <button type="button" onMouseDown={(event) => event.stopPropagation()} onClick={() => setIsAddingFolder((prev) => !prev)} aria-label="Создать папку" className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-2 hover:text-ink">
                  <FolderPlus size={16} aria-hidden="true" />
                </button>
                <button type="button" onClick={() => fileInputRef.current?.click()} aria-label="Загрузить файл" className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-2 hover:text-ink">
                  <Upload size={16} aria-hidden="true" />
                </button>
                <input ref={fileInputRef} type="file" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void onUploadFile(file); event.target.value = '' }} />
              </div>
            </div>
            {isAddingFolder && (
              <form ref={newFolderRef} onSubmit={(event) => { event.preventDefault(); void handleCreateFolder() }} className="anim-pop-in flex gap-1 pt-1">
                <input type="text" value={folderName} onChange={(event) => setFolderName(event.target.value)} placeholder={t('lab.folderName')} autoFocus className="h-8 min-w-0 flex-1 rounded-lg border border-hairline bg-surface-2 px-2 text-sm text-ink" />
                <button type="submit" className="h-8 rounded-lg bg-slate px-3 text-xs font-medium text-surface">{t('common.ok')}</button>
              </form>
            )}
          </div>
          <div
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes(DRAG_PATH_MIME)) return
              event.preventDefault(); setIsRootDragOver(true)
            }}
            onDragLeave={() => setIsRootDragOver(false)}
            onDrop={(event) => {
              event.preventDefault(); setIsRootDragOver(false)
              const src = event.dataTransfer.getData(DRAG_PATH_MIME)
              if (canDropInto(src, '')) void onMoveNode(src, '')
            }}
            className={cn('smooth-scroll flex-1 overflow-y-auto px-2 pt-1 pb-2 transition-colors', isRootDragOver && 'bg-slate-soft/40 ring-1 ring-inset ring-slate')}
          >
            {isLoading ? (
              <div className="p-4 text-sm text-ink-muted">{t('common.loading')}</div>
            ) : tree.length === 0 ? (
              <div className="p-4 text-sm text-ink-muted">{t('lab.projectEmpty')}</div>
            ) : (
              tree.map((node) => (
                <FileTreeItem
                  key={node.path} node={node} depth={0} activePath={activePath} renamingPath={renamingPath} clipboard={clipboard}
                  onOpen={onOpenNode} onOpenMenu={(target, x, y) => setMenu({ node: target, x, y })}
                  onSubmitRename={(target, nextName) => { setRenamingPath(null); void onRenameNode(target.path, nextName) }}
                  onCancelRename={() => setRenamingPath(null)}
                  onMoveNode={(fromPath, toFolder) => { void onMoveNode(fromPath, toFolder) }}
                />
              ))
            )}
          </div>
        </>
      )}
      <FileContextMenu
        menu={menu} clipboard={clipboard} onClose={() => setMenu(null)}
        onCopy={(node) => setClipboard({ mode: 'copy', path: node.path, name: node.name })}
        onCut={(node) => setClipboard({ mode: 'cut', path: node.path, name: node.name })}
        onPaste={(node) => { void handlePaste(node.kind === 'folder' ? node.path : getParentFolder(node.path)) }}
        onRename={(node) => setRenamingPath(node.path)}
        onSendTelegram={(node) => { void onSendTelegramNode(node) }}
        onDelete={(node) => { void onDeleteNode(node) }}
      />
    </aside>
  )
}
