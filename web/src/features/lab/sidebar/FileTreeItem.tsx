import { useState, type DragEvent, type FC, type MouseEvent } from 'react'
import {
  Activity, Box, ChevronRight, FileCode2, FileSpreadsheet,
  FileText, Folder, Image as ImageIcon, Film, MoreHorizontal, Zap,
} from 'lucide-react'
import { TruncatedText } from '@/components/ui'
import { canDropInto, DRAG_PATH_MIME, type IFileClipboard } from '@/features/lab/sidebar/menu'
import { cn } from '@/lib'
import type { IHubFileNode } from '@/store'

export interface IFileTreeItemProps {
  node: IHubFileNode
  depth: number
  activePath: string | null
  renamingPath: string | null
  clipboard: IFileClipboard | null
  onOpen: (node: IHubFileNode) => void
  onOpenMenu: (node: IHubFileNode, x: number, y: number) => void
  onSubmitRename: (node: IHubFileNode, nextName: string) => void
  onCancelRename: () => void
  onMoveNode: (fromPath: string, toFolder: string) => void
}

function getNodeIcon(node: IHubFileNode): FC<{ size?: number; className?: string }> {
  if (node.kind === 'folder') return Folder
  if (node.kind === 'scene') return Box
  if (node.kind === 'plot') return Activity
  if (node.kind === 'circuit') return Zap
  if (node.ext === 'csv') return FileSpreadsheet
  if (['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(node.ext)) return ImageIcon
  if (['mp4', 'webm'].includes(node.ext)) return Film
  if (['py', 'ts', 'js', 'json'].includes(node.ext)) return FileCode2
  return FileText
}

export const FileTreeItem: FC<IFileTreeItemProps> = (props) => {
  const { node, depth, activePath, renamingPath, clipboard, onOpen, onOpenMenu, onSubmitRename, onCancelRename, onMoveNode } = props
  const [isExpanded, setIsExpanded] = useState(true)
  const [isDragOver, setIsDragOver] = useState(false)
  const [draftName, setDraftName] = useState(node.name)

  const Icon = getNodeIcon(node)
  const isActive = activePath === node.path
  const isFolder = node.kind === 'folder'
  const isRenaming = renamingPath === node.path
  const isCut = clipboard?.mode === 'cut' && clipboard.path === node.path

  const handleDragStart = (event: DragEvent<HTMLDivElement>): void => {
    event.dataTransfer.setData(DRAG_PATH_MIME, node.path)
    event.dataTransfer.effectAllowed = 'move'
  }
  const handleDragOver = (event: DragEvent<HTMLDivElement>): void => {
    if (!isFolder || !event.dataTransfer.types.includes(DRAG_PATH_MIME)) return
    event.preventDefault()
    event.stopPropagation()
    setIsDragOver(true)
    if (!isExpanded) setIsExpanded(true)
  }
  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    if (!isFolder) return
    event.preventDefault()
    event.stopPropagation()
    setIsDragOver(false)
    const src = event.dataTransfer.getData(DRAG_PATH_MIME)
    if (canDropInto(src, node.path)) onMoveNode(src, node.path)
  }
  const openMenuAtButton = (event: MouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation()
    const rect = event.currentTarget.getBoundingClientRect()
    onOpenMenu(node, rect.right, rect.bottom + 4)
  }

  return (
    <div>
      <div
        draggable={!isRenaming}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        onContextMenu={(event) => { event.preventDefault(); onOpenMenu(node, event.clientX, event.clientY) }}
        onClick={() => { if (!isRenaming) { if (isFolder) setIsExpanded((prev) => !prev); else onOpen(node) } }}
        style={{ paddingLeft: `${8 + depth * 12}px` }}
        className={cn(
          'group flex h-8 w-full items-center gap-1 rounded-lg pr-1 text-sm transition-colors',
          !isRenaming && 'cursor-pointer',
          isDragOver && 'bg-slate-soft ring-1 ring-slate',
          !isDragOver && isActive && 'bg-slate-soft text-slate font-medium',
          !isDragOver && !isActive && 'text-ink-secondary hover:bg-surface-2 hover:text-ink',
          isCut && 'opacity-50',
        )}
      >
        {isFolder ? (
          <button type="button" onClick={(event) => { event.stopPropagation(); setIsExpanded((prev) => !prev) }} aria-label="Свернуть папку" className="flex h-full w-4 shrink-0 items-center justify-center text-ink-muted hover:text-ink">
            <ChevronRight size={14} aria-hidden="true" className={cn('transition-transform duration-200', isExpanded && 'rotate-90')} />
          </button>
        ) : (
          <span className="h-full w-4 shrink-0" aria-hidden="true" />
        )}
        {isRenaming ? (
          <>
            <Icon size={16} aria-hidden="true" className={cn('shrink-0 mr-1', node.kind === 'scene' && 'text-slate', node.kind === 'plot' && 'text-teal', (node.kind === 'folder' || node.kind === 'circuit') && 'text-amber', node.kind === 'file' && 'text-ink-muted')} />
            <input
              type="text" value={draftName} autoFocus
              onClick={(event) => event.stopPropagation()}
              onFocus={(event) => { setDraftName(node.name); event.target.select() }}
              onChange={(event) => setDraftName(event.target.value)}
              onBlur={onCancelRename}
              onKeyDown={(event) => {
                if (event.key === 'Enter') { event.preventDefault(); if (draftName.trim()) onSubmitRename(node, draftName.trim()) }
                if (event.key === 'Escape') { event.preventDefault(); onCancelRename() }
              }}
              className="h-6 min-w-0 flex-1 rounded bg-surface px-1 text-sm text-ink ring-1 ring-slate"
            />
          </>
        ) : (
          <button type="button" onClick={(event) => { event.stopPropagation(); if (isFolder) setIsExpanded((prev) => !prev); else onOpen(node) }} className="flex h-full min-w-0 flex-1 items-center gap-2 text-left">
            <Icon size={16} aria-hidden="true" className={cn('shrink-0', node.kind === 'scene' && 'text-slate', node.kind === 'plot' && 'text-teal', (node.kind === 'folder' || node.kind === 'circuit') && 'text-amber', node.kind === 'file' && 'text-ink-muted')} />
            <TruncatedText>{node.name}</TruncatedText>
          </button>
        )}
        {!isRenaming && (
          <button
            type="button" onClick={openMenuAtButton} aria-label={`Действия для ${node.name}`}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-muted opacity-0 transition-opacity hover:bg-surface hover:text-ink group-hover:opacity-100 focus:opacity-100"
          >
            <MoreHorizontal size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      {isFolder && node.children && node.children.length > 0 && (
        <div className="collapse-body" data-open={isExpanded}>
          <div className="collapse-inner">
            <div className="flex flex-col">
              {node.children.map((child) => (
                <FileTreeItem key={child.path} {...props} node={child} depth={depth + 1} />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
