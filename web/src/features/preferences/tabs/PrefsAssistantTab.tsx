import type { FC } from 'react'
import { Badge } from '@/components/ui'
import { useT } from '@/lib'

export const PrefsAssistantTab: FC<{ skills: string[]; providersState: string }> = ({ skills, providersState }) => {
  const { t } = useT()
  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold text-ink">{t('prefs.assistantTitle')}</h3>
        <p className="text-sm text-ink-muted">{t('prefs.assistantHint')}</p>
      </div>
      <div className="rounded-2xl border border-hairline bg-surface-2 p-4 flex items-center justify-between">
        <span className="text-sm text-ink">{t('dash.providers')}</span>
        <Badge tone={providersState === 'connected' ? 'sage' : 'amber'}>
          {providersState === 'connected' ? t('dash.connected') : t('dash.standalone')}
        </Badge>
      </div>
      <div className="flex flex-col gap-2">
        <div className="text-sm font-medium text-ink">{t('dash.skills')}</div>
        <div className="flex flex-wrap gap-2">
          {skills.length === 0 ? <span className="text-sm text-ink-muted">—</span> : skills.map((skill) => <Badge key={skill} tone="slate">{skill}</Badge>)}
        </div>
      </div>
    </div>
  )
}
