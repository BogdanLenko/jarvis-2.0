import { useEffect, useRef, type FC } from 'react'
import { createPortal } from 'react-dom'
import { ClipboardPaste, Copy, Pencil, Scissors, Send, Trash2 } from 'lucide-react'
import type { IContextMenuState, IFileClipboard } from '@/features/lab/sidebar/menu/file-clipboard'
import { useT } from '@/lib'

export interface IFileContextMenuProps {
  menu: IContextMenuState | null
  clipboard: IFileClipboard | null
  onClose: () => void
  onCopy: (node: IContextMenuState['node']) => void
  onCut: (node: IContextMenuState['node']) => void
  onPaste: (node: IContextMenuState['node']) => void
  onRename: (node: IContextMenuState['node']) => void
  onSendTelegram: (node: IContextMenuState['node']) => void
  onDelete: (node: IContextMenuState['node']) => void
}

export const FileContextMenu: FC<IFileContextMenuProps> = ({
  menu,
  clipboard,
  onClose,
  onCopy,
  onCut,
  onPaste,
  onRename,
  onSendTelegram,
  onDelete,
}) => {
  const { t } = useT()
  const ref = useRef<HTMLDivElement>(null)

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

  const canSendTg = menu.node.kind === 'file' || menu.node.kind === 'plot'
  const menuW = 200
  const menuH = 180 + (clipboard ? 36 : 0) + (canSendTg ? 36 : 0)
  const left = Math.min(menu.x, window.innerWidth - menuW - 12)
  const top = Math.min(menu.y, window.innerHeight - menuH - 12)

  return createPortal(
    <div
      ref={ref}
      role="menu"
      style={{ left: Math.max(8, left), top: Math.max(8, top) }}
      className="anim-pop-in fixed z-50 flex w-48 flex-col rounded-xl border border-hairline-strong bg-surface p-1 shadow-float"
    >
      <button
        type="button" role="menuitem"
        onClick={() => { onCopy(menu.node); onClose() }}
        className="flex h-8 items-center gap-2 rounded-lg px-3 text-left text-sm text-ink hover:bg-surface-2"
      >
        <Copy size={14} className="text-ink-muted" aria-hidden="true" />
        <span>{t('lab.copy')}</span>
      </button>
      <button
        type="button" role="menuitem"
        onClick={() => { onCut(menu.node); onClose() }}
        className="flex h-8 items-center gap-2 rounded-lg px-3 text-left text-sm text-ink hover:bg-surface-2"
      >
        <Scissors size={14} className="text-ink-muted" aria-hidden="true" />
        <span>{t('lab.cut')}</span>
      </button>
      {clipboard && (
        <button
          type="button" role="menuitem"
          onClick={() => { onPaste(menu.node); onClose() }}
          className="flex h-8 items-center gap-2 rounded-lg px-3 text-left text-sm text-slate hover:bg-slate-soft"
        >
          <ClipboardPaste size={14} aria-hidden="true" />
          <span className="truncate">{t('lab.pasteHere')}</span>
        </button>
      )}
      <button
        type="button" role="menuitem"
        onClick={() => { onRename(menu.node); onClose() }}
        className="flex h-8 items-center gap-2 rounded-lg px-3 text-left text-sm text-ink hover:bg-surface-2"
      >
        <Pencil size={14} className="text-ink-muted" aria-hidden="true" />
        <span>{t('lab.rename')}</span>
      </button>
      {canSendTg && (
        <button
          type="button" role="menuitem"
          onClick={() => { onSendTelegram(menu.node); onClose() }}
          className="flex h-8 items-center gap-2 rounded-lg px-3 text-left text-sm text-slate hover:bg-slate-soft"
        >
          <Send size={14} aria-hidden="true" />
          <span className="truncate">{t('common.sendTg')}</span>
        </button>
      )}
      <span className="my-1 h-px bg-hairline" aria-hidden="true" />
      <button
        type="button" role="menuitem"
        onClick={() => { onDelete(menu.node); onClose() }}
        className="flex h-8 items-center gap-2 rounded-lg px-3 text-left text-sm text-coral hover:bg-coral-soft"
      >
        <Trash2 size={14} aria-hidden="true" />
        <span>{t('common.delete')}</span>
      </button>
    </div>,
    document.body,
  )
}
