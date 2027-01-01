import { useCallback, useEffect, useMemo, useState, type FC } from 'react'
import { DashboardAssistantCard, DashboardKpiRow } from '@/features/dashboard/cards'
import {
  DashboardActivityChart, DashboardDonutChart, DashboardStudyChart,
  type IActivityPoint, type IBreakdownItem, type IDeckStatItem, type IProjectMini,
} from '@/features/dashboard/charts'
import { DashboardTasksCard, type IDashboardTask } from '@/features/dashboard/DashboardTasksCard'
import type { IStudyPayload } from '@/features/study/types'
import { apiClient, useT } from '@/lib'
import { useWorkspaceStore } from '@/store'

interface IPrefsSummary {
  prefs: { memoryNotes: string }
  stats: { projects: number; openTasks: number; cards: number; telegramConnected: boolean; databaseMode: string; timezone: string; authMode: string }
  skills: string[]; providers: string
}
interface IAnalyticsPayload {
  activity: IActivityPoint[]; fileBreakdown: IBreakdownItem[]
  totalFiles: number; boardsCount: number; dueCardsCount: number; streakDays: number
  projects: IProjectMini[]; deckStats: IDeckStatItem[]
}

export const DashboardView: FC = () => {
  const { t } = useT()
  const pushToast = useWorkspaceStore((state) => state.pushToast)
  const syncKey = useWorkspaceStore((state) => `${state.syncRev.tasks}:${state.syncRev.study}:${state.syncRev.files}:${state.syncRev.projects}:${state.syncRev.board}`)
  const [prefs, setPrefs] = useState<IPrefsSummary | null>(null)
  const [tasks, setTasks] = useState<IDashboardTask[]>([])
  const [study, setStudy] = useState<IStudyPayload | null>(null)
  const [analytics, setAnalytics] = useState<IAnalyticsPayload | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const loadAll = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsLoading(true)
    try {
      const [prefsData, tasksData, studyData, analyticsData] = await Promise.all([
        apiClient.get<IPrefsSummary>('/api/prefs'),
        apiClient.get<{ tasks: IDashboardTask[] }>('/api/tasks'),
        apiClient.get<IStudyPayload>('/api/study'),
        apiClient.get<IAnalyticsPayload>('/api/dashboard/analytics'),
      ])
      setPrefs(prefsData); setTasks(tasksData.tasks); setStudy(studyData); setAnalytics(analyticsData)
    } catch (err: unknown) {
      pushToast({ tone: 'error', message: err instanceof Error ? err.message : 'Dashboard load failed' })
    } finally { setIsLoading(false) }
  }, [pushToast])

  useEffect(() => { void loadAll(syncKey === '0:0:0:0:0') }, [loadAll, syncKey])

  const openTasksCount = useMemo(() => tasks.filter((task) => task.status === 'open').length, [tasks])
  const accuracyPct = useMemo(() => {
    const results = study?.quizResults ?? []
    if (results.length === 0) return null
    const totals = results.reduce((acc, item) => ({ score: acc.score + item.score, total: acc.total + item.total }), { score: 0, total: 0 })
    return totals.total > 0 ? Math.round((totals.score / totals.total) * 100) : null
  }, [study?.quizResults])

  return (
    <div className="smooth-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-8 pt-2">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
        <header className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold text-ink">{t('dash.title')}</h1>
          <p className="text-sm text-ink-muted">{t('dash.subtitle')}</p>
        </header>

        {isLoading && !prefs ? (
          <div className="rounded-2xl border border-hairline bg-surface p-8 text-center text-sm text-ink-muted">{t('common.loading')}</div>
        ) : (
          <>
            <DashboardKpiRow projectsCount={prefs?.stats.projects ?? 0} openTasksCount={openTasksCount} accuracyPct={accuracyPct} telegramConnected={Boolean(prefs?.stats.telegramConnected)} />
            {analytics && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="lg:col-span-2">
                  <DashboardActivityChart activity={analytics.activity} streakDays={analytics.streakDays} projects={analytics.projects} />
                </div>
                <DashboardDonutChart items={analytics.fileBreakdown} totalFiles={analytics.totalFiles} boardsCount={analytics.boardsCount} />
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <DashboardTasksCard
                tasks={tasks}
                onCreate={async (payload) => { setTasks((await apiClient.post<{ tasks: IDashboardTask[] }>('/api/tasks', payload)).tasks) }}
                onToggleDone={async (task) => { setTasks((await apiClient.patch<{ tasks: IDashboardTask[] }>('/api/tasks', { id: task.id, status: task.status === 'done' ? 'open' : 'done' })).tasks) }}
                onSnooze={async (task) => { setTasks((await apiClient.patch<{ tasks: IDashboardTask[] }>('/api/tasks', { id: task.id, snoozeMinutes: 60 })).tasks) }}
                onDelete={async (task) => { setTasks((await apiClient.delete<{ tasks: IDashboardTask[] }>('/api/tasks', { id: task.id })).tasks) }}
              />
              <div className="flex flex-col gap-4">
                <DashboardStudyChart study={study} deckStats={analytics?.deckStats ?? []} dueCardsCount={analytics?.dueCardsCount ?? 0} />
                <DashboardAssistantCard
                  telegramConnected={Boolean(prefs?.stats.telegramConnected)}
                  databaseMode={prefs?.stats.databaseMode ?? 'json'}
                  authMode={prefs?.stats.authMode ?? 'dev-local'}
                  timezone={prefs?.stats.timezone ?? 'UTC'}
                  providersState={prefs?.providers ?? 'standalone'}
                  skills={prefs?.skills ?? []}
                  memoryNotes={prefs?.prefs.memoryNotes ?? ''}
                />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
