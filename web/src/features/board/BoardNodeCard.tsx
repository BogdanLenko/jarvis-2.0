import { useMemo, type FC, type PointerEvent } from 'react'
import { FileCode2, FileText, FolderKanban, Pencil, Sigma, StickyNote } from 'lucide-react'
import { Badge } from '@/components/ui'
import type { TPortSide } from '@/features/board/picker'
import { cn, renderLatexHtml, useT } from '@/lib'

export interface IBoardNodeItem {
  id: string; type: 'note' | 'formula' | 'file' | 'project'; title: string; content: string
  x: number; y: number; accent?: string; refPath?: string; projectSlug?: string
}

export interface IBoardNodeCardProps {
  node: IBoardNodeItem; isSelected: boolean; isSnapTarget: boolean
  onPointerDown: (event: PointerEvent<HTMLDivElement>, node: IBoardNodeItem) => void
  onStartConnect: (event: PointerEvent<HTMLButtonElement>, node: IBoardNodeItem, side: TPortSide) => void
  onChangeContent: (id: string, content: string) => void
  onDoubleClick: (node: IBoardNodeItem) => void
  onEditFormula?: (node: IBoardNodeItem) => void
  onExportSvg?: (node: IBoardNodeItem) => void
}

const ICON_MAP = { note: StickyNote, formula: Sigma, file: FileText, project: FolderKanban } as const

export const BoardNodeCard: FC<IBoardNodeCardProps> = ({
  node, isSelected, isSnapTarget, onPointerDown, onStartConnect, onChangeContent, onDoubleClick, onEditFormula, onExportSvg,
}) => {
  const { t } = useT()
  const Icon = ICON_MAP[node.type]
  const latexHtml = useMemo(() => (node.type === 'formula' ? renderLatexHtml(node.content, true) : ''), [node.type, node.content])

  return (
    <div
      style={{ transform: `translate3d(${node.x}px, ${node.y}px, 0)` }}
      onPointerDown={(event) => onPointerDown(event, node)}
      onDoubleClick={() => onDoubleClick(node)}
      className={cn(
        'group absolute left-0 top-0 w-64 touch-none select-none rounded-2xl border bg-surface p-4 shadow-soft transition-shadow cursor-move',
        isSnapTarget ? 'border-sage shadow-float ring-2 ring-sage-soft' : isSelected ? 'border-slate shadow-float' : 'border-hairline hover:border-hairline-strong',
      )}
    >
      <button type="button" aria-label="Тяните для связи слева" onPointerDown={(event) => { event.stopPropagation(); onStartConnect(event, node, 'left') }} className="absolute -left-3.5 top-1/2 flex h-7 w-7 -translate-y-1/2 touch-none items-center justify-center rounded-full">
        <span className={cn('h-3.5 w-3.5 rounded-full border-2 border-surface bg-ink-muted/70 transition-transform hover:scale-125 hover:bg-slate', isSnapTarget ? 'scale-125 bg-sage opacity-100' : 'opacity-70 group-hover:opacity-100')} aria-hidden="true" />
      </button>
      <button type="button" aria-label="Тяните для связи справа" onPointerDown={(event) => { event.stopPropagation(); onStartConnect(event, node, 'right') }} className="absolute -right-3.5 top-1/2 flex h-7 w-7 -translate-y-1/2 touch-none items-center justify-center rounded-full">
        <span className={cn('h-3.5 w-3.5 rounded-full border-2 border-surface bg-ink-muted/70 transition-transform hover:scale-125 hover:bg-slate', isSnapTarget ? 'scale-125 bg-sage opacity-100' : 'opacity-70 group-hover:opacity-100')} aria-hidden="true" />
      </button>

      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-ink-muted">
          <Icon size={16} className="shrink-0 text-slate" aria-hidden="true" />
          <span className="truncate">{node.title}</span>
        </div>
        {node.type === 'project' && <Badge tone="slate">{t('board.project')}</Badge>}
        {node.type === 'file' && <Badge tone="sage">{t('board.file')}</Badge>}
        {node.type === 'formula' && (
          <div className="flex items-center gap-1 opacity-40 transition-opacity group-hover:opacity-100">
            {onEditFormula && (
              <button
                type="button"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => { event.stopPropagation(); onEditFormula(node) }}
                aria-label={t('board.formula')}
                className="flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-ink"
              >
                <Pencil size={12} aria-hidden="true" />
              </button>
            )}
            {onExportSvg && (
              <button
                type="button"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => { event.stopPropagation(); onExportSvg(node) }}
                aria-label={t('board.exportSvg')}
                title={t('board.exportSvg')}
                className="flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:bg-slate-soft hover:text-slate"
              >
                <FileCode2 size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>
      {node.type === 'formula' ? (
        <div className="overflow-x-auto py-2 text-center text-ink" dangerouslySetInnerHTML={{ __html: latexHtml }} />
      ) : node.type === 'note' ? (
        <textarea value={node.content} onChange={(event) => onChangeContent(node.id, event.target.value)} onPointerDown={(event) => event.stopPropagation()} rows={3} className="w-full touch-auto resize-none bg-transparent text-sm leading-relaxed text-ink select-text" />
      ) : (
        <div className="flex flex-col gap-1">
          <p className="text-sm text-ink-secondary">{node.content}</p>
          <span className="text-xs text-ink-muted">{t('board.openHint')}</span>
        </div>
      )}
    </div>
  )
}
