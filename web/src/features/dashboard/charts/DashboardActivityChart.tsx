import { useState, type FC } from 'react'
import { Flame, FolderKanban } from 'lucide-react'
import { Badge } from '@/components/ui'
import { cn, useT } from '@/lib'
import { useWorkspaceStore, WorkspaceTabEnum } from '@/store'

export interface IActivityPoint { date: string; label: string; files: number; quizzes: number; tasks: number; total: number }
export interface IProjectMini { slug: string; name: string; accent: string; fileCount: number }

export const DashboardActivityChart: FC<{
  activity: IActivityPoint[]
  streakDays: number
  projects: IProjectMini[]
}> = ({ activity, streakDays, projects }) => {
  const { t } = useT()
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
  const setActiveProject = useWorkspaceStore((state) => state.setActiveProject)
  const setActiveTab = useWorkspaceStore((state) => state.setActiveTab)

  const maxVal = Math.max(2, ...activity.map((pt) => pt.total))
  const totalSum = activity.reduce((acc, pt) => acc + pt.total, 0)
  const activePoint = hoveredIdx !== null ? activity[hoveredIdx] : activity[activity.length - 1]

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-hairline bg-surface p-5 shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-ink">{t('dash.activity14d')}</h2>
          {activePoint && (
            <div className="mt-1 tabular-mono text-xs text-ink-muted">
              {activePoint.date}: {activePoint.files}f · {activePoint.quizzes}q · {activePoint.tasks}t
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="slate" className="tabular-mono">{totalSum}</Badge>
          <Badge tone={streakDays > 0 ? 'amber' : 'neutral'} className="tabular-mono">
            <Flame size={12} aria-hidden="true" />
            <span>{streakDays}d {t('dash.streak')}</span>
          </Badge>
        </div>
      </div>

      <div className="flex h-36 items-end gap-2 pt-2">
        {activity.map((pt, idx) => {
          const pct = Math.max(pt.total > 0 ? 12 : 4, Math.round((pt.total / maxVal) * 100))
          const isHovered = hoveredIdx === idx
          return (
            <button
              key={pt.date}
              type="button"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              aria-label={`${pt.date}: ${pt.total}`}
              className="group flex h-full flex-1 flex-col items-center justify-end gap-1"
            >
              <div className="relative flex w-full flex-1 items-end">
                <div
                  style={{ height: `${pct}%` }}
                  className={cn(
                    'w-full rounded-t-lg transition-all duration-150',
                    pt.total === 0 ? 'bg-surface-2' : isHovered ? 'bg-teal' : 'bg-slate',
                  )}
                />
              </div>
              <span className="tabular-mono text-xs text-ink-muted">{idx % 3 === 0 || idx === activity.length - 1 ? pt.label.slice(3) : ''}</span>
            </button>
          )
        })}
      </div>

      {projects.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-3">
          {projects.slice(0, 5).map((proj) => (
            <button
              key={proj.slug}
              type="button"
              onClick={() => { setActiveProject(proj.slug); setActiveTab(WorkspaceTabEnum.Lab) }}
              className="inline-flex h-8 items-center gap-2 rounded-full border border-hairline bg-surface-2 px-3 text-xs font-medium text-ink transition-colors hover:border-slate hover:text-slate"
            >
              <FolderKanban size={14} aria-hidden="true" />
              <span className="truncate">{proj.name}</span>
              <span className="tabular-mono text-ink-muted">{proj.fileCount}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
