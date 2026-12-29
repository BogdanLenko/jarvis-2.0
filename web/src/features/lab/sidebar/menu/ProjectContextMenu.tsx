import { useEffect, useRef, useState, type FC } from 'react'
import { createPortal } from 'react-dom'
import { Pencil, Trash2 } from 'lucide-react'
import { cn, useT } from '@/lib'
import type { IHubProject } from '@/store'

export interface IProjectContextMenuState {
  project: IHubProject
  x: number
  y: number
}

export interface IProjectContextMenuProps {
  menu: IProjectContextMenuState | null
  onClose: () => void
  onRename: (project: IHubProject) => void
  onDelete: (project: IHubProject) => void
}

export const ProjectContextMenu: FC<IProjectContextMenuProps> = ({
  menu,
  onClose,
  onRename,
  onDelete,
}) => {
  const { t } = useT()
  const ref = useRef<HTMLDivElement>(null)
  const [confirming, setConfirming] = useState(false)

  useEffect(() => { setConfirming(false) }, [menu])

  useEffect(() => {
    if (!menu) return
    const onDown = (event: MouseEvent): void => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose()
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [menu, onClose])

  if (!menu) return null

  const menuW = 208
  const menuH = 92
  const left = Math.min(menu.x, window.innerWidth - menuW - 12)
  const top = Math.min(menu.y, window.innerHeight - menuH - 12)

  return createPortal(
    <div
      ref={ref}
      role="menu"
      style={{ left: Math.max(8, left), top: Math.max(8, top) }}
      className="anim-pop-in fixed z-50 flex w-52 flex-col rounded-xl border border-hairline-strong bg-surface p-1 shadow-float"
    >
      <button
        type="button" role="menuitem"
        onClick={() => { onRename(menu.project); onClose() }}
        className="flex h-8 items-center gap-2 rounded-lg px-3 text-left text-sm text-ink hover:bg-surface-2"
      >
        <Pencil size={14} className="shrink-0 text-ink-muted" aria-hidden="true" />
        <span>{t('lab.rename')}</span>
      </button>
      <span className="my-1 h-px bg-hairline" aria-hidden="true" />
      <button
        type="button" role="menuitem"
        onClick={() => {
          if (!confirming) { setConfirming(true); return }
          onDelete(menu.project)
          onClose()
        }}
        className={cn(
          'flex h-8 items-center gap-2 rounded-lg px-3 text-left text-sm transition-colors',
          confirming ? 'bg-coral text-surface font-medium' : 'text-coral hover:bg-coral-soft',
        )}
      >
        <Trash2 size={14} className="shrink-0" aria-hidden="true" />
        <span className="truncate">{confirming ? t('lab.confirmDelete') : t('common.delete')}</span>
      </button>
    </div>,
    document.body,
  )
}
