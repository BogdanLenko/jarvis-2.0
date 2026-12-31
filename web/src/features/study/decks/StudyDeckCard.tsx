import type { FC } from 'react'
import { CheckSquare, Layers, Trash2, Trophy } from 'lucide-react'
import { Badge, TruncatedText } from '@/components/ui'
import type { IStudyDeckItem } from '@/features/study/types'
import { useT } from '@/lib'

const ACCENT_BG: Record<string, string> = {
  slate: 'bg-slate', teal: 'bg-teal', sage: 'bg-sage',
  amber: 'bg-amber', coral: 'bg-coral', plum: 'bg-plum',
}

export interface IStudyDeckCardProps {
  deck: IStudyDeckItem
  cardsCount: number
  dueCount: number
  masteredCount: number
  quizzesCount: number
  bestMatchMs: number | null
  onOpen: () => void
  onDelete: () => void
}

export const StudyDeckCard: FC<IStudyDeckCardProps> = ({
  deck, cardsCount, dueCount, masteredCount, quizzesCount, bestMatchMs, onOpen, onDelete,
}) => {
  const { t } = useT()
  const pct = cardsCount > 0 ? Math.round((masteredCount / cardsCount) * 100) : 0

  return (
    <div className="group relative flex flex-col gap-4 overflow-hidden rounded-2xl border border-hairline bg-surface p-5 shadow-soft transition-all hover:border-hairline-strong hover:shadow-float">
      <div className={`absolute inset-x-0 top-0 h-1 ${ACCENT_BG[deck.accent] ?? 'bg-slate'}`} aria-hidden="true" />
      <button type="button" onClick={onOpen} className="flex flex-col gap-3 text-left">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-ink"><TruncatedText>{deck.name}</TruncatedText></h3>
            {deck.description && <p className="mt-1 line-clamp-2 text-xs text-ink-muted">{deck.description}</p>}
          </div>
          {dueCount > 0 && <Badge tone="amber">{dueCount} {t('study.dueNow')}</Badge>}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
          <span className="inline-flex items-center gap-1 rounded-lg bg-surface-2 px-2 py-1">
            <Layers size={12} aria-hidden="true" />
            <span className="tabular-mono">{cardsCount}</span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg bg-surface-2 px-2 py-1">
            <CheckSquare size={12} aria-hidden="true" />
            <span className="tabular-mono">{quizzesCount}</span>
          </span>
          {bestMatchMs !== null && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-sage-soft px-2 py-1 text-sage">
              <Trophy size={12} aria-hidden="true" />
              <span className="tabular-mono">{(bestMatchMs / 1000).toFixed(1)}s</span>
            </span>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex justify-between text-xs text-ink-muted">
            <span>{t('dash.deckProgress')}</span>
            <span className="tabular-mono">{pct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-hairline-strong">
            <div className={`h-full rounded-full transition-all duration-200 ${ACCENT_BG[deck.accent] ?? 'bg-slate'}`} style={{ width: `${pct}%` }} />
          </div>
        </div>
      </button>

      <button
        type="button"
        onClick={(event) => { event.stopPropagation(); onDelete() }}
        aria-label={t('study.deleteDeck')}
        className="absolute right-3 bottom-3 flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted opacity-0 transition-opacity hover:bg-coral-soft hover:text-coral group-hover:opacity-100"
      >
        <Trash2 size={14} aria-hidden="true" />
      </button>
    </div>
  )
}
