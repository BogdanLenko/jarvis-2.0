import { useMemo, type FC } from 'react'
import { Badge } from '@/components/ui'
import { renderLatexHtml, useT } from '@/lib'

export interface IStudyCardItem {
  id: string
  deck: string
  front: string
  back: string
  formula?: string
  intervalDays: number
  ease: number
  dueAt: string
  reps: number
}

export interface IFlashcardStageProps {
  card: IStudyCardItem
  isFlipped: boolean
  onToggleFlip: () => void
}

export const FlashcardStage: FC<IFlashcardStageProps> = ({ card, isFlipped, onToggleFlip }) => {
  const { t } = useT()
  const formulaHtml = useMemo(
    () => (card.formula ? renderLatexHtml(card.formula, true) : ''),
    [card.formula],
  )

  return (
    <div className="flip-stage h-80 w-full max-w-xl">
      <button
        type="button"
        onClick={onToggleFlip}
        aria-label={isFlipped ? 'Показать вопрос' : 'Показать ответ'}
        className="flip-card text-left"
        data-flipped={isFlipped}
      >
        <div className="flip-face flex flex-col justify-between rounded-3xl border border-hairline bg-surface p-7 shadow-float">
          <div className="flex items-center justify-between">
            <Badge tone="slate">{card.deck}</Badge>
            <span className="text-xs text-ink-muted">{t('study.question')}</span>
          </div>
          <p className="text-center text-lg font-medium leading-relaxed text-ink">{card.front}</p>
          <span className="text-center text-xs text-ink-muted">{t('study.flipHint')}</span>
        </div>
        <div className="flip-face flip-back flex flex-col justify-between rounded-3xl border border-hairline-strong bg-surface p-7 shadow-float">
          <div className="flex items-center justify-between">
            <Badge tone="sage">{card.deck}</Badge>
            <span className="text-xs text-ink-muted">{t('study.answer')}</span>
          </div>
          <div className="flex flex-col gap-4">
            {formulaHtml && (
              <div className="overflow-x-auto text-center text-ink" dangerouslySetInnerHTML={{ __html: formulaHtml }} />
            )}
            <p className="text-center text-sm leading-relaxed text-ink-secondary">{card.back}</p>
          </div>
          <span className="text-center tabular-mono text-xs text-ink-muted">
            Повторений: {card.reps} · Интервал: {Math.round(card.intervalDays)} дн.
          </span>
        </div>
      </button>
    </div>
  )
}
