import { useState, type FC } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui'
import { useT } from '@/lib'

export interface IDashboardTaskFormProps {
  onCreate: (payload: { title: string; mode: 'reminder' | 'agent'; rrule?: string }) => Promise<void>
}

export const DashboardTaskForm: FC<IDashboardTaskFormProps> = ({ onCreate }) => {
  const { t } = useT()
  const [title, setTitle] = useState('')
  const [mode, setMode] = useState<'reminder' | 'agent'>('reminder')
  const [rrule, setRrule] = useState('')

  const handleSubmit = async (): Promise<void> => {
    if (!title.trim()) return
    await onCreate({ title: title.trim(), mode, ...(rrule.trim() ? { rrule: rrule.trim() } : {}) })
    setTitle('')
    setRrule('')
  }

  return (
    <form
      onSubmit={(event) => { event.preventDefault(); void handleSubmit() }}
      className="flex flex-wrap items-center gap-2"
    >
      <input
        type="text"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder={t('dash.taskPlaceholder')}
        className="h-9 min-w-44 flex-1 rounded-xl border border-hairline bg-surface-2 px-3 text-sm text-ink"
      />
      <select
        value={mode}
        onChange={(event) => setMode(event.target.value === 'agent' ? 'agent' : 'reminder')}
        aria-label={t('dash.modeReminder')}
        className="h-9 rounded-xl border border-hairline bg-surface-2 px-3 text-sm text-ink"
      >
        <option value="reminder">{t('dash.modeReminder')}</option>
        <option value="agent">{t('dash.modeAgent')}</option>
      </select>
      <input
        type="text"
        value={rrule}
        onChange={(event) => setRrule(event.target.value)}
        placeholder={t('dash.rulePlaceholder')}
        className="h-9 w-36 rounded-xl border border-hairline bg-surface-2 px-3 tabular-mono text-xs text-ink"
      />
      <Button type="submit" size="sm" variant="primary">
        <Plus size={16} aria-hidden="true" />
        <span>{t('common.add')}</span>
      </Button>
    </form>
  )
}
