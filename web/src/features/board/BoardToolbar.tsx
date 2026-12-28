import type { FC } from 'react'
import { FileText, FolderKanban, Minus, Plus, Sigma, StickyNote, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui'
import { cn, useT } from '@/lib'

export interface IBoardToolbarProps {
  activePicker: 'file' | 'project' | null
  zoom: number
  hasSelection: boolean
  onAddNote: () => void
  onAddFormula: () => void
  onTogglePicker: (mode: 'file' | 'project') => void
  onZoomStep: (delta: number) => void
  onResetZoom: () => void
  onDeleteSelected: () => void
}

export const BoardToolbar: FC<IBoardToolbarProps> = ({
  activePicker,
  zoom,
  hasSelection,
  onAddNote,
  onAddFormula,
  onTogglePicker,
  onZoomStep,
  onResetZoom,
  onDeleteSelected,
}) => {
  const { t } = useT()
  return (
    <div
      className="absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border border-hairline bg-surface p-2 shadow-float max-w-full overflow-x-auto"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <Button size="sm" variant="ghost" onClick={onAddNote}>
        <StickyNote size={16} aria-hidden="true" />
        <span>{t('board.note')}</span>
      </Button>
      <Button size="sm" variant="ghost" onClick={onAddFormula}>
        <Sigma size={16} aria-hidden="true" />
        <span>{t('board.formula')}</span>
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => onTogglePicker('file')}
        className={cn(activePicker === 'file' && 'bg-sage-soft text-sage')}
      >
        <FileText size={16} aria-hidden="true" />
        <span>{t('board.file')}</span>
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => onTogglePicker('project')}
        className={cn(activePicker === 'project' && 'bg-slate-soft text-slate')}
      >
        <FolderKanban size={16} aria-hidden="true" />
        <span>{t('board.project')}</span>
      </Button>
      <span className="h-5 w-px bg-hairline mx-1" aria-hidden="true" />
      <button
        type="button"
        onClick={() => onZoomStep(-0.15)}
        aria-label="Уменьшить масштаб"
        className="flex h-8 w-8 items-center justify-center rounded-full text-ink-secondary hover:bg-surface-2 hover:text-ink"
      >
        <Minus size={14} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onResetZoom}
        aria-label="Сбросить масштаб"
        className="min-w-12 rounded-full px-2 py-1 text-center tabular-mono text-xs text-ink-secondary hover:bg-surface-2 hover:text-ink"
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        type="button"
        onClick={() => onZoomStep(0.15)}
        aria-label="Увеличить масштаб"
        className="flex h-8 w-8 items-center justify-center rounded-full text-ink-secondary hover:bg-surface-2 hover:text-ink"
      >
        <Plus size={14} aria-hidden="true" />
      </button>
      {hasSelection && (
        <>
          <span className="h-5 w-px bg-hairline mx-1" aria-hidden="true" />
          <Button size="sm" variant="danger" onClick={onDeleteSelected}>
            <Trash2 size={16} aria-hidden="true" />
            <span>{t('common.delete')}</span>
          </Button>
        </>
      )}
    </div>
  )
}
