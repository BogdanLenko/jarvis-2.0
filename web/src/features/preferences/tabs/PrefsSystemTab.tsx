import type { FC } from 'react'
import { Badge } from '@/components/ui'
import { useT } from '@/lib'

export interface IPrefsStats {
  projects: number
  openTasks: number
  cards: number
  telegramConnected: boolean
  databaseMode: string
  timezone: string
  authMode: string
}

export const PrefsSystemTab: FC<{ stats: IPrefsStats | null }> = ({ stats }) => {
  const { t } = useT()
  const rows: Array<{ label: string; value: string; tone: 'sage' | 'amber' | 'slate' }> = [
    { label: t('dash.tgLink'), value: stats?.telegramConnected ? t('dash.connected') : t('dash.standalone'), tone: stats?.telegramConnected ? 'sage' : 'amber' },
    { label: t('dash.storage'), value: stats?.databaseMode === 'sqlite' ? 'SQLite' : 'JSON', tone: 'slate' },
    { label: t('dash.auth'), value: stats?.authMode ?? '—', tone: stats?.authMode === 'telegram-initdata' ? 'sage' : 'amber' },
  ]

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold text-ink">{t('prefs.systemTitle')}</h3>
        <p className="text-sm text-ink-muted">{t('prefs.systemHint')}</p>
      </div>
      <div className="flex flex-col gap-2">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between rounded-2xl border border-hairline bg-surface-2 px-4 py-3 text-sm">
            <span className="text-ink-secondary">{row.label}</span>
            <Badge tone={row.tone}>{row.value}</Badge>
          </div>
        ))}
      </div>
    </div>
  )
}
