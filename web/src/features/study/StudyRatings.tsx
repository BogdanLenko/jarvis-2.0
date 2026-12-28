import type { FC } from 'react'
import { cn, useT, type TTranslationKey } from '@/lib'

export type TStudyRating = 'again' | 'hard' | 'good' | 'easy'

const RATINGS: Array<{ id: TStudyRating; key: TTranslationKey; hint: string; tone: string }> = [
  { id: 'again', key: 'study.again', hint: '< 10m', tone: 'hover:border-coral hover:bg-coral-soft hover:text-coral' },
  { id: 'hard', key: 'study.hard', hint: '1.2×', tone: 'hover:border-amber hover:bg-amber-soft hover:text-amber' },
  { id: 'good', key: 'study.good', hint: '2.0×', tone: 'hover:border-slate hover:bg-slate-soft hover:text-slate' },
  { id: 'easy', key: 'study.easy', hint: '2.8×', tone: 'hover:border-sage hover:bg-sage-soft hover:text-sage' },
]

export const StudyRatings: FC<{ onRate: (rating: TStudyRating) => void }> = ({ onRate }) => {
  const { t } = useT()
  return (
    <div className="grid w-full max-w-xl grid-cols-2 gap-2 sm:grid-cols-4">
      {RATINGS.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onRate(item.id)}
          className={cn(
            'flex flex-col items-center gap-1 rounded-2xl border border-hairline bg-surface px-3 py-3 text-ink shadow-soft transition-colors',
            item.tone,
          )}
        >
          <span className="text-sm font-medium">{t(item.key)}</span>
          <span className="tabular-mono text-xs text-ink-muted">{item.hint}</span>
        </button>
      ))}
    </div>
  )
}
