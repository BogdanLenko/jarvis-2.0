import { useState, type FC } from 'react'
import { Save } from 'lucide-react'
import { Button } from '@/components/ui'
import { useT } from '@/lib'

export interface ICodeViewerProps {
  initialContent: string
  fileName: string
  onSave: (content: string) => Promise<void>
}

export const CodeViewer: FC<ICodeViewerProps> = ({ initialContent, fileName, onSave }) => {
  const { t } = useT()
  const [content, setContent] = useState(initialContent)
  const [isSaving, setIsSaving] = useState(false)

  const handleSave = async (): Promise<void> => {
    setIsSaving(true)
    try { await onSave(content) } finally { setIsSaving(false) }
  }

  return (
    <div className="flex h-full flex-col gap-3 p-6 overflow-hidden">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-ink">{fileName}</h2>
        <Button size="sm" variant="primary" onClick={() => void handleSave()} disabled={isSaving}>
          <Save size={16} aria-hidden="true" />
          <span>{isSaving ? t('common.saving') : t('common.save')}</span>
        </Button>
      </div>
      <textarea
        value={content}
        onChange={(event) => setContent(event.target.value)}
        spellCheck={false}
        className="smooth-scroll min-h-0 flex-1 w-full resize-none rounded-2xl border border-hairline bg-surface p-4 tabular-mono text-sm leading-relaxed text-ink shadow-soft"
      />
    </div>
  )
}
