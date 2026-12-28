import type { FC } from 'react'
import { RotateCcw } from 'lucide-react'
import { Badge, Button } from '@/components/ui'
import type { IStudyQuizResult } from '@/features/study/types'
import { useT } from '@/lib'

export interface IQuizSummaryProps {
  title: string
  score: number
  total: number
  recentResults: IStudyQuizResult[]
  onRestart: () => void
  onBackToList: () => void
}

export const QuizSummary: FC<IQuizSummaryProps> = ({
  title,
  score,
  total,
  recentResults,
  onRestart,
  onBackToList,
}) => {
  const { t, locale } = useT()
  const pct = total > 0 ? Math.round((score / total) * 100) : 0
  const tone = pct >= 80 ? 'sage' : pct >= 50 ? 'amber' : 'coral'

  return (
    <div className="flex w-full max-w-2xl flex-col gap-5 rounded-3xl border border-hairline bg-surface p-7 shadow-float">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          <p className="text-sm text-ink-muted">Результат сохранён в историю обучения.</p>
        </div>
        <Badge tone={tone} className="text-sm px-3 py-1 tabular-mono">
          {score} / {total} · {pct}%
        </Badge>
      </div>

      {recentResults.length > 0 && (
        <div className="flex flex-col gap-2 rounded-2xl bg-surface-2 p-4">
          <div className="text-xs font-medium text-ink-muted">{t('study.attempts')}</div>
          <div className="flex flex-col gap-1">
            {recentResults.slice(0, 4).map((item) => (
              <div key={item.id} className="flex items-center justify-between text-xs tabular-mono text-ink-secondary">
                <span>{new Date(item.completedAt).toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                <span className="text-ink">{item.score}/{item.total}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={onRestart}>
          <RotateCcw size={16} aria-hidden="true" />
          <span>{t('study.restart')}</span>
        </Button>
        <Button variant="ghost" onClick={onBackToList}>{t('study.backToList')}</Button>
      </div>
    </div>
  )
}
