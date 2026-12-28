import type { FC } from 'react'
import { FileText, FolderKanban, Minus, Plus, Sigma, StickyNote, Trash2 } from 'lucide-react'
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

const TOOL_BTN = 'inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium text-ink-secondary whitespace-nowrap transition-colors hover:bg-surface-2 hover:text-ink md:h-9 md:gap-1.5 md:px-3 md:text-sm'

export const BoardToolbar: FC<IBoardToolbarProps> = ({
  activePicker, zoom, hasSelection, onAddNote, onAddFormula, onTogglePicker, onZoomStep, onResetZoom, onDeleteSelected,
}) => {
  const { t } = useT()
  return (
    <div
      className="safe-pb absolute bottom-3 inset-x-2 z-20 mx-auto flex w-fit max-w-full items-center gap-0.5 rounded-full border border-hairline bg-surface p-1.5 shadow-float md:bottom-5 md:gap-1 md:p-2"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <button type="button" onClick={onAddNote} className={TOOL_BTN}>
        <StickyNote size={14} aria-hidden="true" />
        <span>{t('board.note')}</span>
      </button>
      <button type="button" onClick={onAddFormula} className={TOOL_BTN}>
        <Sigma size={14} aria-hidden="true" />
        <span>{t('board.formula')}</span>
      </button>
      <button
        type="button"
        onClick={() => onTogglePicker('file')}
        className={cn(TOOL_BTN, activePicker === 'file' && 'bg-sage-soft text-sage')}
      >
        <FileText size={14} aria-hidden="true" />
        <span>{t('board.file')}</span>
      </button>
      <button
        type="button"
        onClick={() => onTogglePicker('project')}
        className={cn(TOOL_BTN, activePicker === 'project' && 'bg-slate-soft text-slate')}
      >
        <FolderKanban size={14} aria-hidden="true" />
        <span>{t('board.project')}</span>
      </button>
      <div className="hidden items-center gap-1 md:flex">
        <span className="mx-1 h-5 w-px bg-hairline" aria-hidden="true" />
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
      </div>
      {hasSelection && (
        <>
          <span className="mx-0.5 h-5 w-px bg-hairline md:mx-1" aria-hidden="true" />
          <button
            type="button"
            onClick={onDeleteSelected}
            aria-label={t('common.delete')}
            title={t('common.delete')}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-coral text-surface transition-transform active:scale-95 md:h-9 md:w-auto md:gap-1.5 md:px-3 md:text-sm md:font-medium"
          >
            <Trash2 size={14} aria-hidden="true" />
            <span className="hidden md:inline">{t('common.delete')}</span>
          </button>
        </>
      )}
    </div>
  )
}
