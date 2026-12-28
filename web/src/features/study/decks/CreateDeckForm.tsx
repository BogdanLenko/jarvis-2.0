import { useState, type FC } from 'react'
import { Button } from '@/components/ui'
import { cn, useT } from '@/lib'

const ACCENTS = ['slate', 'teal', 'sage', 'amber', 'coral', 'plum'] as const
const SWATCH_CLASS: Record<string, string> = {
  slate: 'bg-slate', teal: 'bg-teal', sage: 'bg-sage',
  amber: 'bg-amber', coral: 'bg-coral', plum: 'bg-plum',
}

export interface ICreateDeckFormProps {
  onCreate: (payload: { name: string; description: string; accent: string }) => Promise<void>
  onCancel: () => void
}

export const CreateDeckForm: FC<ICreateDeckFormProps> = ({ onCreate, onCancel }) => {
  const { t } = useT()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [accent, setAccent] = useState<string>('slate')
  const [isSaving, setIsSaving] = useState(false)

  const handleSubmit = async (): Promise<void> => {
    if (!name.trim()) return
    setIsSaving(true)
    try { await onCreate({ name: name.trim(), description: description.trim(), accent }) }
    finally { setIsSaving(false) }
  }

  return (
    <form
      onSubmit={(event) => { event.preventDefault(); void handleSubmit() }}
      className="anim-fade-in flex flex-col gap-3 rounded-2xl border border-hairline bg-surface p-5 shadow-soft"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t('study.deckName')}
          autoFocus
          className="h-10 rounded-xl border border-hairline bg-surface-2 px-3 text-sm text-ink placeholder:text-ink-muted focus:border-slate focus:outline-none"
        />
        <input
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder={t('study.deckDesc')}
          className="h-10 rounded-xl border border-hairline bg-surface-2 px-3 text-sm text-ink placeholder:text-ink-muted focus:border-slate focus:outline-none"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {ACCENTS.map((item) => (
            <button
              key={item}
              type="button"
              aria-label={item}
              onClick={() => setAccent(item)}
              className={cn(
                'h-6 w-6 rounded-full transition-transform',
                SWATCH_CLASS[item],
                accent === item ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface scale-110' : 'opacity-70 hover:opacity-100',
              )}
            />
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={onCancel}>{t('common.cancel')}</Button>
          <Button type="submit" size="sm" variant="primary" disabled={!name.trim() || isSaving}>{t('common.create')}</Button>
        </div>
      </div>
    </form>
  )
}
