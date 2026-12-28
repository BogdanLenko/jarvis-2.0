import type { FC } from 'react'
import { Badge } from '@/components/ui'
import { useT } from '@/lib'

export interface IDashboardKpiRowProps {
  projectsCount: number
  openTasksCount: number
  accuracyPct: number | null
  telegramConnected: boolean
}

export const DashboardKpiRow: FC<IDashboardKpiRowProps> = ({
  projectsCount,
  openTasksCount,
  accuracyPct,
  telegramConnected,
}) => {
  const { t } = useT()

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div className="rounded-2xl border border-hairline bg-surface p-4 shadow-soft">
        <div className="text-xs text-ink-muted">{t('dash.kpiProjects')}</div>
        <div className="mt-1 tabular-mono text-2xl font-semibold text-ink">{projectsCount}</div>
      </div>
      <div className="rounded-2xl border border-hairline bg-surface p-4 shadow-soft">
        <div className="text-xs text-ink-muted">{t('dash.kpiTasks')}</div>
        <div className="mt-1 tabular-mono text-2xl font-semibold text-ink">{openTasksCount}</div>
      </div>
      <div className="rounded-2xl border border-hairline bg-surface p-4 shadow-soft">
        <div className="text-xs text-ink-muted">{t('dash.kpiStudy')}</div>
        <div className="mt-1 tabular-mono text-2xl font-semibold text-ink">
          {accuracyPct === null ? '—' : `${accuracyPct}%`}
        </div>
      </div>
      <div className="rounded-2xl border border-hairline bg-surface p-4 shadow-soft">
        <div className="text-xs text-ink-muted">{t('dash.kpiStatus')}</div>
        <div className="mt-2">
          <Badge tone={telegramConnected ? 'sage' : 'amber'}>
            {telegramConnected ? t('dash.connected') : t('dash.standalone')}
          </Badge>
        </div>
      </div>
    </div>
  )
}
