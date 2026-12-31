import { useState, type FC } from 'react'
import { Check, Clock, Trash2 } from 'lucide-react'
import { Badge, Button, TruncatedText } from '@/components/ui'
import { DashboardTaskForm } from '@/features/dashboard/cards'
import { cn, useT } from '@/lib'

export interface IDashboardTask {
  id: number
  title: string
  status: 'open' | 'done' | 'cancelled'
  mode: 'reminder' | 'agent'
  rrule: string | null
  nextRunAt: string | null
}

export interface IDashboardTasksCardProps {
  tasks: IDashboardTask[]
  onCreate: (payload: { title: string; mode: 'reminder' | 'agent'; rrule?: string }) => Promise<void>
  onToggleDone: (task: IDashboardTask) => Promise<void>
  onSnooze: (task: IDashboardTask) => Promise<void>
  onDelete: (task: IDashboardTask) => Promise<void>
}

export const DashboardTasksCard: FC<IDashboardTasksCardProps> = ({
  tasks,
  onCreate,
  onToggleDone,
  onSnooze,
  onDelete,
}) => {
  const { t, locale } = useT()
  const [showDone, setShowDone] = useState(false)
  const active = tasks.filter((task) => task.status !== 'cancelled' && (showDone || task.status === 'open'))

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-hairline bg-surface p-5 shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-ink">{t('dash.tasksTitle')}</h2>
        <Button size="sm" variant="ghost" onClick={() => setShowDone((prev) => !prev)}>
          {showDone ? t('dash.hideDone') : t('dash.showDone')}
        </Button>
      </div>

      <DashboardTaskForm onCreate={onCreate} />

      <div className="flex flex-col gap-2">
        {active.length === 0 ? (
          <div className="rounded-xl border border-dashed border-hairline-strong p-6 text-center text-sm text-ink-muted">
            {t('dash.noTasks')}
          </div>
        ) : (
          active.map((task) => {
            const isDone = task.status === 'done'
            return (
              <div key={task.id} className="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => void onToggleDone(task)}
                  aria-label={task.title}
                  className={cn(
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                    isDone ? 'border-sage bg-sage text-surface' : 'border-ink-muted text-transparent hover:border-slate',
                  )}
                >
                  <Check size={14} aria-hidden="true" />
                </button>
                <div className="min-w-0 flex-1">
                  <TruncatedText className={cn('text-sm font-medium text-ink', isDone && 'line-through text-ink-muted')}>
                    {task.title}
                  </TruncatedText>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    <Badge tone={task.mode === 'agent' ? 'plum' : 'neutral'}>
                      {task.mode === 'agent' ? t('dash.modeAgent') : t('dash.modeReminder')}
                    </Badge>
                    {task.rrule && <Badge tone="teal">{task.rrule}</Badge>}
                    {task.nextRunAt && (
                      <Badge>
                        <Clock size={12} aria-hidden="true" />
                        <span>{new Date(task.nextRunAt).toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                      </Badge>
                    )}
                  </div>
                </div>
                {!isDone && (
                  <button
                    type="button"
                    onClick={() => void onSnooze(task)}
                    className="rounded-lg bg-surface px-2 py-1 text-xs font-medium text-ink-secondary hover:text-ink"
                  >
                    +1h
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void onDelete(task)}
                  aria-label={t('common.delete')}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-coral-soft hover:text-coral"
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            )
          })
        )}
      </div>
    </section>
  )
}
