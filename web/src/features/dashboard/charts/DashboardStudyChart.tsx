import type { FC } from 'react'
import { ArrowRight, Trophy } from 'lucide-react'
import { Badge, Button } from '@/components/ui'
import type { IStudyPayload } from '@/features/study/types'
import { useT } from '@/lib'
import { useWorkspaceStore, WorkspaceTabEnum } from '@/store'

export interface IDeckStatItem { name: string; accent: string; cards: number; mastered: number; quizzes: number }

export const DashboardStudyChart: FC<{
  study: IStudyPayload | null
  deckStats: IDeckStatItem[]
  dueCardsCount: number
}> = ({ study, deckStats, dueCardsCount }) => {
  const { t } = useT()
  const setActiveTab = useWorkspaceStore((state) => state.setActiveTab)
  const openStudyDeck = useWorkspaceStore((state) => state.openStudyDeck)

  const recent = (study?.quizResults ?? []).slice(0, 8).reverse()
  const records = study?.matchRecords ?? []
  const w = 360; const h = 96; const pad = 16
  const points = recent.map((item, idx) => {
    const pct = Math.round((item.score / Math.max(1, item.total)) * 100)
    const x = recent.length === 1 ? w / 2 : pad + (idx / (recent.length - 1)) * (w - pad * 2)
    const y = h - pad - (pct / 100) * (h - pad * 2)
    return { x, y, pct, deck: item.deck }
  })
  const lineD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const areaD = points.length > 1 ? `${lineD} L ${points[points.length - 1]!.x.toFixed(1)} ${h - pad} L ${points[0]!.x.toFixed(1)} ${h - pad} Z` : ''

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-hairline bg-surface p-5 shadow-soft">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold text-ink">{t('dash.studyTitle')}</h2>
          {dueCardsCount > 0 && <Badge tone="amber">{dueCardsCount} {t('study.dueNow')}</Badge>}
        </div>
        <Button size="sm" variant="ghost" onClick={() => setActiveTab(WorkspaceTabEnum.Study)}>
          <span>{t('dash.openStudy')}</span>
          <ArrowRight size={14} aria-hidden="true" />
        </Button>
      </div>

      {points.length > 0 ? (
        <div className="rounded-xl bg-surface-2 p-3">
          <div className="mb-1 text-xs font-medium text-ink-muted">{t('dash.quizTrend')}</div>
          <svg viewBox={`0 0 ${w} ${h}`} className="h-24 w-full">
            {areaD && <path d={areaD} fill="var(--sage)" fillOpacity="0.16" />}
            {lineD && <path d={lineD} fill="none" stroke="var(--sage)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
            {points.map((p, i) => (
              <circle key={`${p.deck}-${i}`} cx={p.x} cy={p.y} r="4" fill="var(--surface)" stroke="var(--sage)" strokeWidth="2">
                <title>{`${p.deck}: ${p.pct}%`}</title>
              </circle>
            ))}
          </svg>
        </div>
      ) : (
        <div className="rounded-xl bg-surface-2 p-4 text-xs text-ink-muted">{t('dash.noQuizzesYet')}</div>
      )}

      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-ink-muted">{t('dash.deckProgress')}</span>
        {deckStats.slice(0, 5).map((deck) => {
          const pct = deck.cards > 0 ? Math.round((deck.mastered / deck.cards) * 100) : 0
          return (
            <button
              key={deck.name}
              type="button"
              onClick={() => openStudyDeck(deck.name)}
              className="flex flex-col gap-1 rounded-xl bg-surface-2 px-3 py-2 text-left transition-colors hover:bg-surface-2/80"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="truncate font-medium text-ink">{deck.name}</span>
                <span className="tabular-mono text-ink-muted">{deck.mastered}/{deck.cards} ({pct}%)</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-hairline-strong">
                <div className="h-full rounded-full bg-slate transition-all duration-200" style={{ width: `${pct}%` }} />
              </div>
            </button>
          )
        })}
      </div>

      {records.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {records.slice(0, 3).map((record) => (
            <Badge key={record.deck} tone="sage" className="tabular-mono">
              <Trophy size={12} aria-hidden="true" />
              <span>{record.deck}: {(record.bestMs / 1000).toFixed(1)}s</span>
            </Badge>
          ))}
        </div>
      )}
    </section>
  )
}
