import type { FC } from 'react'
import { ArrowLeft, CheckSquare, Layers, Timer } from 'lucide-react'
import { Badge } from '@/components/ui'
import type { TStudyMode } from '@/features/study/types/study-types'
import { cn, useT, type TTranslationKey } from '@/lib'

export interface IStudyHeaderProps {
  deckName: string
  mode: TStudyMode
  onBackToDecks: () => void
  onChangeMode: (mode: TStudyMode) => void
  cardsCount: number
  testsTaken: number
  accuracyPct: number | null
}

const MODES: Array<{ id: TStudyMode; key: TTranslationKey; icon: FC<{ size?: number }> }> = [
  { id: 'cards', key: 'study.cards', icon: Layers },
  { id: 'quiz', key: 'study.quiz', icon: CheckSquare },
  { id: 'match', key: 'study.match', icon: Timer },
]

export const StudyHeader: FC<IStudyHeaderProps> = ({
  deckName,
  mode,
  onBackToDecks,
  onChangeMode,
  cardsCount,
  testsTaken,
  accuracyPct,
}) => {
  const { t } = useT()
  return (
    <div className="flex w-full max-w-4xl flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToDecks}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-hairline bg-surface px-3 text-sm text-ink-secondary shadow-soft transition-colors hover:border-hairline-strong hover:text-ink"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>{t('study.allDecks')}</span>
          </button>
          <h1 className="truncate text-lg font-semibold text-ink">{deckName}</h1>
        </div>

        <div className="flex items-center gap-2">
          <Badge tone="neutral">{t('study.statCards')}: {cardsCount}</Badge>
          <Badge tone="slate">{t('study.statTests')}: {testsTaken}</Badge>
          {accuracyPct !== null && <Badge tone="sage">{t('study.statAccuracy')}: {accuracyPct}%</Badge>}
        </div>
      </div>

      <div className="inline-flex self-start rounded-full border border-hairline bg-surface p-1 shadow-soft">
        {MODES.map((item) => {
          const Icon = item.icon
          const isActive = mode === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeMode(item.id)}
              className={cn(
                'inline-flex h-8 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors',
                isActive ? 'bg-surface-2 text-ink' : 'text-ink-secondary hover:text-ink',
              )}
            >
              <Icon size={16} />
              <span>{t(item.key)}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
