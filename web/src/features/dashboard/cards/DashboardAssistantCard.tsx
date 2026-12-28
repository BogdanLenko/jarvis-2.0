import type { FC } from 'react'
import { Brain, Cpu } from 'lucide-react'
import { Badge, Button } from '@/components/ui'
import { useT } from '@/lib'
import { useWorkspaceStore } from '@/store'

export interface IDashboardAssistantCardProps {
  telegramConnected: boolean
  databaseMode: string
  authMode: string
  timezone: string
  providersState: string
  skills: string[]
  memoryNotes: string
}

export const DashboardAssistantCard: FC<IDashboardAssistantCardProps> = ({
  telegramConnected,
  databaseMode,
  authMode,
  timezone,
  providersState,
  skills,
  memoryNotes,
}) => {
  const { t } = useT()
  const openPrefsAt = useWorkspaceStore((state) => state.openPrefsAt)

  const rows: Array<{ label: string; value: string; tone: 'sage' | 'amber' | 'slate' | 'neutral' }> = [
    { label: t('dash.tgLink'), value: telegramConnected ? t('dash.connected') : t('dash.standalone'), tone: telegramConnected ? 'sage' : 'amber' },
    { label: t('dash.providers'), value: providersState === 'connected' ? t('dash.connected') : t('dash.standalone'), tone: providersState === 'connected' ? 'sage' : 'neutral' },
    { label: t('dash.storage'), value: databaseMode === 'sqlite' ? 'SQLite' : 'JSON', tone: 'slate' },
    { label: t('dash.auth'), value: authMode, tone: authMode === 'telegram-initdata' ? 'sage' : 'amber' },
    { label: t('dash.timezone'), value: timezone, tone: 'neutral' },
  ]

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-hairline bg-surface p-5 shadow-soft">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-ink">{t('dash.assistantTitle')}</h2>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => openPrefsAt('assistant')}>
            <Cpu size={14} aria-hidden="true" />
            <span>{t('dash.openAssistant')}</span>
          </Button>
          <Button size="sm" variant="ghost" onClick={() => openPrefsAt('memory')}>
            <Brain size={14} aria-hidden="true" />
            <span>{t('dash.openMemory')}</span>
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2 text-sm">
            <span className="text-ink-secondary">{row.label}</span>
            <Badge tone={row.tone}>{row.value}</Badge>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-ink-muted">{t('dash.skills')}</span>
        <div className="flex flex-wrap gap-1.5">
          {skills.length === 0 ? (
            <span className="text-xs text-ink-muted">—</span>
          ) : (
            skills.map((skill) => <Badge key={skill} tone="slate">{skill}</Badge>)
          )}
        </div>
      </div>

      <div className="rounded-xl border border-hairline bg-surface-2/60 p-3 text-xs text-ink-secondary">
        {memoryNotes.trim() ? memoryNotes.slice(0, 220) : t('dash.memoryEmpty')}
      </div>
    </section>
  )
}
