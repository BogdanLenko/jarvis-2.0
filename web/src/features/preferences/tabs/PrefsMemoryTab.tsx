import { useState, type FC } from 'react'
import { Save } from 'lucide-react'
import { Button } from '@/components/ui'
import { useT } from '@/lib'

export const PrefsMemoryTab: FC<{ initialNotes: string; onSave: (notes: string) => Promise<void> }> = ({ initialNotes, onSave }) => {
  const { t } = useT()
  const [notes, setNotes] = useState(initialNotes)
  const [isSaving, setIsSaving] = useState(false)
  const handleSave = async (): Promise<void> => { setIsSaving(true); try { await onSave(notes) } finally { setIsSaving(false) } }

  return (
    <div className="flex h-full flex-col gap-4 p-6">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-ink">{t('prefs.memoryTitle')}</h3>
          <p className="text-sm text-ink-muted">{t('prefs.memoryHint')}</p>
        </div>
        <Button size="sm" variant="primary" onClick={() => void handleSave()} disabled={isSaving}>
          <Save size={16} aria-hidden="true" />
          <span>{isSaving ? t('common.saving') : t('common.save')}</span>
        </Button>
      </div>
      <textarea
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        placeholder={t('prefs.memoryPlaceholder')}
        className="min-h-48 flex-1 resize-none rounded-2xl bg-surface-2/65 p-4 text-sm text-ink placeholder:text-ink-muted focus:ring-1 focus:ring-slate"
      />
    </div>
  )
}
